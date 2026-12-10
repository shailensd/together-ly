import crypto from 'crypto';
import { StreamClient } from '@stream-io/node-sdk';
import { ENV } from './env.js';
import { squadChannelId } from '../utils/squadIds.js';

// Squad calls use their own call type, "squad", whose permissions let only call MEMBERS join
// (see scripts/setup-call-type.mjs). Our server decides who becomes a member: it checks squad
// membership first. So the people who can join a squad's call are exactly the squad's members,
// not "anyone signed in who has the link".
export const SQUAD_CALL_TYPE = 'squad';

// Created on first use so that tests and tools that never place a call never need Stream keys.
let client;
const videoClient = () => (client ??= new StreamClient(ENV.STREAM_API_KEY, ENV.STREAM_API_SECRET));

// Each call is its own room: "squad-<squad id>-<random>". Stream only rings people when a room is
// CREATED with ring on (ringing an existing room does nothing), so a fresh room per call is what
// makes ringing work. The older permanent room "squad-<squad id>" still works for old chat links.
const legacyCallId = (squadId) => squadChannelId(squadId);
export const newCallId = (squadId) => `${squadChannelId(squadId)}-${crypto.randomBytes(5).toString('hex')}`;
export const isSquadCallId = (squadId, callId) =>
    callId === legacyCallId(squadId) || new RegExp(`^${legacyCallId(squadId)}-[a-f0-9]{10}$`).test(callId);

const callById = (callId) => videoClient().video.call(SQUAD_CALL_TYPE, callId);

// The role the "squad" call type grants join permission to. It must be set explicitly: a member
// added without a role is treated as an ordinary "user", which that call type gives nothing.
export const CALL_MEMBER_ROLE = 'call_member';
const asMember = (user_id) => ({ user_id, role: CALL_MEMBER_ROLE });

// Makes sure a squad call exists and that this user may join it. Called only after the backend has
// verified the user is an active member of an open squad, and that callId belongs to that squad.
export const ensureSquadCall = async (squadId, userId, callId = legacyCallId(squadId)) => {
    const call = callById(callId);
    await call.getOrCreate({ data: { created_by_id: userId, custom: { squadId: String(squadId) }, members: [asMember(userId)] } });
    // getOrCreate only sets members when it creates the call, so add this person explicitly. This also
    // corrects the role of anyone who was added earlier without one.
    await call.updateCallMembers({ update_members: [asMember(userId)] });
    return { callType: SQUAD_CALL_TYPE, callId };
};

// Starts a NEW call and rings every other squad member (Stream skips the caller). memberIds are the
// squad's active members, from our database.
export const ringSquadCall = async (squadId, callerId, memberIds, { audioOnly = false } = {}) => {
    const callId = newCallId(squadId);
    await callById(callId).getOrCreate({
        ring: true,
        video: !audioOnly,
        data: {
            created_by_id: callerId,
            custom: { squadId: String(squadId), audioOnly },
            members: [...new Set([callerId, ...memberIds])].map(asMember),
        },
    });
    return { callType: SQUAD_CALL_TYPE, callId, audioOnly };
};

// Called when someone leaves or is removed, so an old call membership cannot outlive squad membership.
// Covers the squad's permanent room and every per-call room created for it.
export const removeCallMember = async (squadId, userId) => {
    const found = await videoClient().video.queryCalls({
        filter_conditions: { 'custom.squadId': String(squadId) },
        limit: 100,
    });
    const ids = new Set([legacyCallId(squadId), ...(found.calls ?? []).map((c) => c.call.id)]);
    await Promise.allSettled([...ids].map((id) => callById(id).updateCallMembers({ remove_members: [userId] })));
};

// One-time setup (npm run calls:setup): creates or updates the "squad" call type so that only
// call members can join. Starts from the default type's permissions so nothing else changes.
export const setupSquadCallType = async () => {
    const video = videoClient().video;
    const defaults = (await video.getCallType({ name: 'default' })).grants;
    const union = (...lists) => [...new Set(lists.flat().filter(Boolean))];
    const grants = {
        ...defaults,
        // Everything an ordinary signed-in user could do now needs call membership.
        call_member: union(defaults.call_member, defaults.user),
        user: [],
        guest: [],
        anonymous: [],
    };
    try {
        await video.updateCallType({ name: SQUAD_CALL_TYPE, grants });
        return 'updated';
    } catch (error) {
        await video.createCallType({ name: SQUAD_CALL_TYPE, grants });
        return 'created';
    }
};
