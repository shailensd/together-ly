import * as Sentry from '@sentry/node';
import { ContextEntry, MAX_CONTEXT_TEXT, MAX_ACTIVE_ENTRIES_PER_SQUAD } from '../models/contextEntry.model.js';
import { User } from '../models/user.model.js';
import { getSquadMessage } from '../config/stream.js';
import { findSecrets } from '../utils/secrets.js';
import { findContextEntries } from '../services/context.service.js';
import { buildContextMarkdown } from '../utils/contextMarkdown.js';

const squadIsWritable = (squad) => ['open', 'active'].includes(squad.status);
const CLOSED_MESSAGE = 'This squad is closed, so its context can no longer change';

// Reads a message from Stream and applies every rule an entry's text must satisfy.
// Used by both "add" and "refresh from source", so the two can never drift apart.
// Returns { message, text } on success, or { status, error } describing the failure.
// `rejectedNote` finishes the secret warning ("It was not added." / "The entry was left unchanged.").
const readSquadMessage = async (squad, messageId, { component, rejectedNote }) => {
    let message;
    try {
        message = await getSquadMessage(squad._id, messageId);
    } catch (error) {
        Sentry.captureException(error, { tags: { component } });
        return { status: 502, error: 'Could not read the message. Please try again.' };
    }

    const text = message?.text?.trim();
    if (!message || message.type === 'deleted' || message.deleted_at || !text) {
        return { status: 404, error: 'Message not found in this squad' };
    }
    if (message.type !== 'regular' && message.type !== 'reply') {
        return { status: 422, error: 'Only regular chat messages can be used' };
    }
    if (text.length > MAX_CONTEXT_TEXT) {
        return { status: 422, error: `Message is too long (limit ${MAX_CONTEXT_TEXT} characters)` };
    }

    // Report the secret TYPES found, never the secret itself.
    const secrets = findSecrets(text);
    if (secrets.length > 0) {
        return {
            status: 422,
            error: `This message looks like it contains a secret (${secrets.join(', ')}). ${rejectedNote}`,
        };
    }

    return { message, text };
};

// The squadId in the filter is what stops someone reaching entries of another squad.
const loadEntry = (req) =>
    ContextEntry.findOne({ _id: req.params.entryId, squadId: req.squad._id, status: { $ne: 'removed' } });

const activeCount = (squadId) => ContextEntry.countDocuments({ squadId, status: 'active' });
const LIMIT_MESSAGE = 'This squad has reached its context limit. Remove old entries first.';

export const addContext = async (req, res) => {
    const { messageId, tag } = req.body;
    const squad = req.squad;

    if (!squadIsWritable(squad)) return res.status(409).json({ error: CLOSED_MESSAGE });

    const existing = await ContextEntry.findOne({
        squadId: squad._id,
        sourceMessageId: messageId,
        status: { $ne: 'removed' },
    });
    if (existing) return res.status(409).json({ error: 'This message is already in the context' });

    // Read the message from Stream; never trust text sent by the browser.
    const result = await readSquadMessage(squad, messageId, { component: 'addContext', rejectedNote: 'It was not added.' });
    if (result.error) return res.status(result.status).json({ error: result.error });

    if ((await activeCount(squad._id)) >= MAX_ACTIVE_ENTRIES_PER_SQUAD) {
        return res.status(409).json({ error: LIMIT_MESSAGE });
    }

    const { message, text } = result;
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

const findEntries = (req) => findContextEntries(req.squad._id, req.validatedQuery);

export const listContext = async (req, res) => {
    const entries = await findEntries(req);

    // Show who added each entry (people can remove entries, so they should know whose they are).
    const adders = await User.find({ clerkId: { $in: [...new Set(entries.map((e) => e.addedBy))] } });
    const nameById = new Map(adders.map((u) => [u.clerkId, u.name]));

    res.json({
        entries: entries.map((e) => ({ ...e.toObject(), addedByName: nameById.get(e.addedBy) ?? 'Unknown user' })),
    });
};

// Only the tag can be edited, never the text: the text is a quote attributed to a named
// teammate, and letting members rewrite it would allow forged quotes to reach everyone's AI tools.
export const updateContextTag = async (req, res) => {
    if (!squadIsWritable(req.squad)) return res.status(409).json({ error: CLOSED_MESSAGE });

    const entry = await loadEntry(req);
    if (!entry) return res.status(404).json({ error: 'Context entry not found' });

    entry.tag = req.body.tag;
    await entry.save();
    res.json({ entry });
};

// Marks an entry as replaced by a newer one. The replaced entry stops reaching AI tools
// (MCP and export read active entries only) but stays visible to people, with a link to its replacement.
export const supersedeContext = async (req, res) => {
    if (!squadIsWritable(req.squad)) return res.status(409).json({ error: CLOSED_MESSAGE });

    const entry = await loadEntry(req);
    if (!entry) return res.status(404).json({ error: 'Context entry not found' });
    if (entry.status !== 'active') return res.status(409).json({ error: 'Only active entries can be superseded' });

    if (entry._id.equals(req.body.supersededBy)) {
        return res.status(400).json({ error: 'An entry cannot supersede itself' });
    }

    // The replacement must be an ACTIVE entry of the SAME squad. Requiring "active" also makes
    // loops impossible: a superseded entry can never be the replacement for another one.
    const replacement = await ContextEntry.findOne({
        _id: req.body.supersededBy,
        squadId: req.squad._id,
        status: 'active',
    });
    if (!replacement) return res.status(404).json({ error: 'The replacement must be an active entry in this squad' });

    entry.status = 'superseded';
    entry.supersededBy = replacement._id;
    await entry.save();
    res.json({ entry });
};

export const restoreContext = async (req, res) => {
    if (!squadIsWritable(req.squad)) return res.status(409).json({ error: CLOSED_MESSAGE });

    const entry = await loadEntry(req);
    if (!entry) return res.status(404).json({ error: 'Context entry not found' });
    if (entry.status !== 'superseded') return res.status(409).json({ error: 'This entry is not superseded' });

    // Restoring makes an entry active again, so the per-squad cap applies.
    if ((await activeCount(req.squad._id)) >= MAX_ACTIVE_ENTRIES_PER_SQUAD) {
        return res.status(409).json({ error: LIMIT_MESSAGE });
    }

    entry.status = 'active';
    entry.supersededBy = undefined;
    await entry.save();
    res.json({ entry });
};

// Re-reads the original chat message. If its author edited it, the entry gets the new text.
// The text still comes from Stream (never from the caller) and goes through the same rules
// as a new entry, so a message edited to contain a secret is refused and the entry is left alone.
export const refreshContext = async (req, res) => {
    if (!squadIsWritable(req.squad)) return res.status(409).json({ error: CLOSED_MESSAGE });

    const entry = await loadEntry(req);
    if (!entry) return res.status(404).json({ error: 'Context entry not found' });

    const result = await readSquadMessage(req.squad, entry.sourceMessageId, {
        component: 'refreshContext',
        rejectedNote: 'The entry was left unchanged.',
    });
    if (result.error) {
        const error = result.status === 404 ? 'The original message was deleted. The entry was left unchanged.' : result.error;
        return res.status(result.status).json({ error });
    }

    if (result.text === entry.text) return res.json({ entry, changed: false });

    entry.text = result.text;
    entry.refreshedAt = new Date();
    await entry.save();
    res.json({ entry, changed: true });
};

export const removeContext = async (req, res) => {
    // Any active member may remove an entry (the spec's safety net for bad or stale entries).
    // Removal stays allowed even after a squad closes: it is the way to take out something
    // sensitive that was shared by mistake.
    const entry = await ContextEntry.findOneAndUpdate(
        { _id: req.params.entryId, squadId: req.squad._id, status: { $ne: 'removed' } },
        { status: 'removed' },
        { new: true }
    );
    if (!entry) return res.status(404).json({ error: 'Context entry not found' });

    // Anything this entry had replaced would now be hidden with no replacement, so bring it back.
    await ContextEntry.updateMany(
        { squadId: req.squad._id, supersededBy: entry._id, status: 'superseded' },
        { status: 'active', $unset: { supersededBy: 1 } }
    );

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
