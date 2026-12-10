import * as Sentry from '@sentry/node';
import { Squad } from '../models/squad.model.js';
import { Membership } from '../models/membership.model.js';
import { User } from '../models/user.model.js';
import {
    createSquadChannel,
    addSquadChannelMember,
    removeSquadChannelMember,
} from '../config/stream.js';
import { ensureSquadCall, ringSquadCall, isSquadCallId, removeCallMember } from '../config/streamVideo.js';
import { closeSquad as closeSquadNow, closeIfExpired, extendDeadline, archiveSquad, deleteSquad } from '../services/squadLifecycle.service.js';

// The invite code is a secret: only the owner may see it.
const toSquadJson = (squad, { isOwner = false } = {}) => {
    const json = squad.toObject();
    if (!isOwner) delete json.inviteCode;
    return json;
};

const isDuplicateKeyError = (error) => error?.code === 11000;

export const createSquad = async (req, res) => {
    const ownerId = req.auth().userId;

    // ownerId comes from the verified session, never from the request body.
    const squad = await Squad.create({ ...req.body, ownerId });
    await Membership.create({
        squadId: squad._id,
        userId: ownerId,
        role: 'owner',
        status: 'active',
        joinedAt: new Date(),
    });

    try {
        squad.streamChannelId = await createSquadChannel({
            squadId: squad._id,
            name: squad.title,
            ownerId,
        });
        await squad.save();
    } catch (error) {
        // No database transaction spans Stream, so undo our own writes by hand
        // instead of leaving a squad that has no chat channel.
        Sentry.captureException(error, { tags: { component: 'createSquad' } });
        await Membership.deleteMany({ squadId: squad._id });
        await Squad.deleteOne({ _id: squad._id });
        return res.status(502).json({ error: 'Could not create the squad chat. Please try again.' });
    }

    res.status(201).json({ squad: toSquadJson(squad, { isOwner: true }) });
};

export const listMySquads = async (req, res) => {
    const userId = req.auth().userId;
    const memberships = await Membership.find({ userId, status: 'active' });
    const found = await Squad.find({ _id: { $in: memberships.map((m) => m.squadId) } }).sort({ deadline: 1 });
    const squads = await Promise.all(found.map((s) => closeIfExpired(s)));
    const ownerOf = new Set(memberships.filter((m) => m.role === 'owner').map((m) => m.squadId.toString()));

    res.json({
        squads: squads.map((s) => toSquadJson(s, { isOwner: ownerOf.has(s._id.toString()) })),
    });
};

export const getSquad = (req, res) => {
    res.json({ squad: toSquadJson(req.squad, { isOwner: req.membership.role === 'owner' }) });
};

export const joinSquad = async (req, res) => {
    const userId = req.auth().userId;
    const squad = await closeIfExpired(await Squad.findOne({ inviteCode: req.body.inviteCode }));
    if (!squad) return res.status(404).json({ error: 'Invalid invite code' });

    if (!['open', 'active'].includes(squad.status)) {
        return res.status(409).json({ error: 'This squad is no longer accepting members' });
    }

    const existing = await Membership.findOne({ squadId: squad._id, userId });
    if (existing) {
        if (existing.status === 'removed') {
            return res.status(403).json({ error: 'You cannot rejoin this squad' });
        }
        return res.status(409).json({
            error: existing.status === 'active' ? 'You are already a member' : 'Your request is already pending',
        });
    }

    try {
        await Membership.create({ squadId: squad._id, userId, role: 'member', status: 'requested' });
    } catch (error) {
        // Two simultaneous requests: the unique index let only one through.
        if (isDuplicateKeyError(error)) return res.status(409).json({ error: 'Your request is already pending' });
        throw error;
    }

    res.status(201).json({ status: 'requested', squadId: squad._id, squadTitle: squad.title });
};

export const listMembers = async (req, res) => {
    const isOwner = req.membership.role === 'owner';
    // Pending requests are only visible to the owner.
    const statuses = isOwner ? ['active', 'requested'] : ['active'];
    const memberships = await Membership.find({ squadId: req.squad._id, status: { $in: statuses } });

    const users = await User.find({ clerkId: { $in: memberships.map((m) => m.userId) } });
    const byClerkId = new Map(users.map((u) => [u.clerkId, u]));

    res.json({
        members: memberships.map((m) => ({
            userId: m.userId,
            name: byClerkId.get(m.userId)?.name ?? 'Unknown user',
            image: byClerkId.get(m.userId)?.image,
            role: m.role,
            status: m.status,
        })),
    });
};

export const approveMember = async (req, res) => {
    const { userId } = req.params;
    const squad = req.squad;

    if (!['open', 'active'].includes(squad.status)) {
        return res.status(409).json({ error: 'This squad is no longer accepting members' });
    }

    const membership = await Membership.findOne({ squadId: squad._id, userId, status: 'requested' });
    if (!membership) return res.status(404).json({ error: 'No pending request from this user' });

    const activeCount = await Membership.countDocuments({ squadId: squad._id, status: 'active' });
    if (activeCount >= squad.maxMembers) {
        return res.status(409).json({ error: 'The squad is full' });
    }

    // Database first, chat second. If chat access fails we undo the approval, so
    // the worst case is "approved but not yet in chat", never "in chat without approval".
    membership.status = 'active';
    membership.joinedAt = new Date();
    await membership.save();

    try {
        await addSquadChannelMember(squad._id, userId);
    } catch (error) {
        Sentry.captureException(error, { tags: { component: 'approveMember' } });
        membership.status = 'requested';
        membership.joinedAt = undefined;
        await membership.save();
        return res.status(502).json({ error: 'Could not add the member to the chat. Please try again.' });
    }

    res.json({ userId, status: 'active' });
};

export const removeMember = async (req, res) => {
    const { userId } = req.params;
    const callerId = req.auth().userId;
    const isOwner = req.membership.role === 'owner';

    // Owners can remove anyone; members can only remove themselves (leave).
    if (!isOwner && userId !== callerId) {
        return res.status(403).json({ error: 'Only the squad owner can remove other members' });
    }

    const membership = await Membership.findOne({
        squadId: req.squad._id,
        userId,
        status: { $in: ['active', 'requested'] },
    });
    if (!membership) return res.status(404).json({ error: 'Member not found' });

    if (membership.role === 'owner') {
        return res.status(409).json({ error: 'The owner cannot leave. Close the squad instead.' });
    }

    // Chat first, database second: if chat removal fails nothing has changed and
    // we report the error, so a removed person never keeps reading the chat.
    if (membership.status === 'active') {
        try {
            await removeSquadChannelMember(req.squad._id, userId);
        } catch (error) {
            Sentry.captureException(error, { tags: { component: 'removeMember' } });
            return res.status(502).json({ error: 'Could not remove the member from the chat. Please try again.' });
        }
    }

    membership.status = 'removed';
    await membership.save();

    // They must not keep a seat in the call room. Best effort: the chat is already closed to them.
    if (membership.role !== 'owner') {
        await removeCallMember(req.squad._id, userId).catch((error) =>
            Sentry.captureException(error, { tags: { component: 'removeMember-call' } })
        );
    }
    res.json({ userId, status: 'removed' });
};

// Owner only. Final: a closed squad is never reopened, and nothing is deleted.
export const closeSquad = async (req, res) => {
    if (!['open', 'active'].includes(req.squad.status)) {
        return res.status(409).json({ error: 'This squad is already closed' });
    }
    const squad = await closeSquadNow(req.squad, 'owner');
    res.json({ squad: toSquadJson(squad, { isOwner: true }) });
};

// Owner only. Moves the deadline later; may reopen a squad that closed because time ran out.
export const extendSquadDeadline = async (req, res) => {
    const result = await extendDeadline(req.squad, req.body.deadline);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json({ squad: toSquadJson(result.squad, { isOwner: true }) });
};

// Owner only. Hides a closed squad from everyone's list (reversible).
export const archiveSquadNow = async (req, res) => {
    const result = await archiveSquad(req.squad, true);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json({ squad: toSquadJson(result.squad, { isOwner: true }) });
};

export const unarchiveSquad = async (req, res) => {
    const result = await archiveSquad(req.squad, false);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json({ squad: toSquadJson(result.squad, { isOwner: true }) });
};

// Owner only. Permanently deletes a closed or archived squad and all its data.
export const deleteSquadNow = async (req, res) => {
    const result = await deleteSquad(req.squad);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.status(204).end();
};

// Members only, while the squad is running. Two uses:
//  - { ring: true, audioOnly? } starts a NEW call and rings the other active members.
//  - { callId? } joins an existing call (or the squad's older permanent room when callId is omitted).
// Either way the caller becomes a call member only after the squad-membership check, so only
// people who passed it can join the room.
export const joinSquadCall = async (req, res) => {
    if (!['open', 'active'].includes(req.squad.status)) {
        return res.status(409).json({ error: 'This squad is closed, so calls are no longer available' });
    }
    const { ring, audioOnly, callId } = req.body;
    const userId = req.auth().userId;
    // A room id must belong to THIS squad, so a member of one squad cannot touch another squad's rooms.
    if (callId && !isSquadCallId(req.squad._id, callId)) {
        return res.status(422).json({ error: 'That call does not belong to this squad' });
    }
    try {
        if (ring) {
            // Who gets rung comes from our database, never from the request.
            const members = await Membership.find({ squadId: req.squad._id, status: 'active' });
            return res.json(await ringSquadCall(req.squad._id, userId, members.map((m) => m.userId), { audioOnly: !!audioOnly }));
        }
        res.json(await ensureSquadCall(req.squad._id, userId, callId));
    } catch (error) {
        Sentry.captureException(error, { tags: { component: 'squad-call' } });
        res.status(502).json({ error: 'Could not start the call. Please try again.' });
    }
};
