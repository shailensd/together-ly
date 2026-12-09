import * as Sentry from '@sentry/node';
import { ContextEntry, MAX_CONTEXT_TEXT, MAX_ACTIVE_ENTRIES_PER_SQUAD } from '../models/contextEntry.model.js';
import { User } from '../models/user.model.js';
import { getSquadMessage } from '../config/stream.js';
import { findSecrets } from '../utils/secrets.js';
import { buildContextMarkdown } from '../utils/contextMarkdown.js';

export const addContext = async (req, res) => {
    const { messageId, tag } = req.body;
    const squad = req.squad;

    // Closed or archived squads are read-only.
    if (!['open', 'active'].includes(squad.status)) {
        return res.status(409).json({ error: 'This squad is closed, so its context can no longer change' });
    }

    const existing = await ContextEntry.findOne({
        squadId: squad._id,
        sourceMessageId: messageId,
        status: { $ne: 'removed' },
    });
    if (existing) return res.status(409).json({ error: 'This message is already in the context' });

    // Read the message from Stream; never trust text sent by the browser.
    let message;
    try {
        message = await getSquadMessage(squad._id, messageId);
    } catch (error) {
        Sentry.captureException(error, { tags: { component: 'addContext' } });
        return res.status(502).json({ error: 'Could not read the message. Please try again.' });
    }

    const text = message?.text?.trim();
    if (!message || message.type === 'deleted' || message.deleted_at || !text) {
        return res.status(404).json({ error: 'Message not found in this squad' });
    }
    if (message.type !== 'regular' && message.type !== 'reply') {
        return res.status(422).json({ error: 'Only regular chat messages can be added' });
    }
    if (text.length > MAX_CONTEXT_TEXT) {
        return res.status(422).json({ error: `Message is too long (limit ${MAX_CONTEXT_TEXT} characters)` });
    }

    // Report the secret TYPES found, never the secret itself.
    const secrets = findSecrets(text);
    if (secrets.length > 0) {
        return res.status(422).json({
            error: `This message looks like it contains a secret (${secrets.join(', ')}). It was not added.`,
        });
    }

    const activeCount = await ContextEntry.countDocuments({ squadId: squad._id, status: 'active' });
    if (activeCount >= MAX_ACTIVE_ENTRIES_PER_SQUAD) {
        return res.status(409).json({ error: 'This squad has reached its context limit. Remove old entries first.' });
    }

    const entry = await ContextEntry.create({
        squadId: squad._id,
        senderId: message.user?.id ?? 'unknown',
        senderName: message.user?.name ?? message.user?.id ?? 'Unknown',
        text,
        sourceMessageId: messageId,
        sourceTimestamp: message.created_at ?? new Date(),
        addedBy: req.auth().userId,
        tag,
    });

    res.status(201).json({ entry });
};

const findEntries = (req) => {
    const { tag, since, limit } = req.validatedQuery ?? {};
    const filter = { squadId: req.squad._id, status: 'active' };
    if (tag) filter.tag = tag;
    if (since) filter.createdAt = { $gt: since };
    return ContextEntry.find(filter).sort({ createdAt: 1 }).limit(limit ?? 100);
};

export const listContext = async (req, res) => {
    const entries = await findEntries(req);

    // Show who added each entry (people can remove entries, so they should know whose they are).
    const adders = await User.find({ clerkId: { $in: [...new Set(entries.map((e) => e.addedBy))] } });
    const nameById = new Map(adders.map((u) => [u.clerkId, u.name]));

    res.json({
        entries: entries.map((e) => ({ ...e.toObject(), addedByName: nameById.get(e.addedBy) ?? 'Unknown user' })),
    });
};

export const removeContext = async (req, res) => {
    // Any active member may remove an entry (the spec's safety net for bad or stale entries).
    // The squadId in the filter is what stops someone removing entries from another squad.
    const entry = await ContextEntry.findOneAndUpdate(
        { _id: req.params.entryId, squadId: req.squad._id, status: { $ne: 'removed' } },
        { status: 'removed' },
        { new: true }
    );
    if (!entry) return res.status(404).json({ error: 'Context entry not found' });
    res.json({ entryId: entry._id, status: 'removed' });
};

export const exportContext = async (req, res) => {
    const entries = await findEntries(req);
    res.set({
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': 'attachment; filename="team-context.md"',
        'X-Content-Type-Options': 'nosniff',
    });
    res.send(buildContextMarkdown(req.squad, entries));
};
