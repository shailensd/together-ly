import * as Sentry from '@sentry/node';
import { Squad } from '../models/squad.model.js';
import { Membership } from '../models/membership.model.js';
import { Task } from '../models/task.model.js';
import { ContextEntry } from '../models/contextEntry.model.js';
import { ContextSummary } from '../models/contextSummary.model.js';
import {
    freezeSquadChannel,
    unfreezeSquadChannel,
    sendSquadSystemMessage,
    setSquadChannelArchived,
    deleteSquadChannel,
} from '../config/stream.js';

const OPEN_STATUSES = ['open', 'active'];
const BATCH = 200;

// Closes a squad, once. `reason` is 'owner' (closed by hand) or 'deadline'. Returns the closed squad, or the current squad if somebody
// else closed it first.
//
// The status check is part of the database update itself, so if two requests try
// to close the same squad at the same moment exactly one of them wins. Only the
// winner freezes the chat, so it is frozen once, not twice.
export const closeSquad = async (squad, reason = 'deadline') => {
    const closed = await Squad.findOneAndUpdate(
        { _id: squad._id, status: { $in: OPEN_STATUSES } },
        { $set: { status: 'closed', closedAt: new Date(), closedReason: reason } },
        { new: true }
    );
    if (!closed) return Squad.findById(squad._id);

    // The squad is closed in our database either way. If Stream is down the chat stays
    // writable for now, but the context, summaries and tasks are already locked.
    try {
        await freezeSquadChannel(closed._id);
    } catch (error) {
        Sentry.captureException(error, { tags: { component: 'squad-close-freeze' } });
    }
    return closed;
};

// There is no scheduled job: a squad whose deadline has passed is closed the first
// time anyone touches it afterwards. Callers use the returned squad.
export const closeIfExpired = async (squad, now = new Date()) => {
    if (!squad || !OPEN_STATUSES.includes(squad.status) || squad.deadline > now) return squad;
    return closeSquad(squad);
};

// Closes every squad whose deadline has passed, whether or not anyone has opened it since.
// Run by the scheduled job so the chat freezes on time. Safe to run repeatedly: closing
// is atomic, so a squad someone else just closed is skipped and never frozen twice.
export const closeExpiredSquads = async (now = new Date()) => {
    const expired = await Squad.find({ status: { $in: OPEN_STATUSES }, deadline: { $lte: now } }).limit(BATCH);
    let closed = 0;
    for (const squad of expired) {
        const result = await closeIfExpired(squad, now);
        if (result?.status === 'closed') closed++;
    }
    return { found: expired.length, closed };
};

const formatUtc = (date) => date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

// Moves the deadline later. Returns { squad } on success or { status, error } to send back.
//
// - An open squad just gets the new deadline.
// - A squad that closed BECAUSE ITS DEADLINE PASSED is reopened: the chat is unfrozen first (if
//   that fails nothing has changed and the owner can retry), then the squad is reopened.
// - A squad the owner closed by hand stays closed: they were told that is final.
// The reminder is re-armed so the new deadline gets its own reminder, and the chat is told.
export const extendDeadline = async (squad, newDeadline) => {
    const isOpen = OPEN_STATUSES.includes(squad.status);
    const reopening = squad.status === 'closed' && squad.closedReason === 'deadline';
    if (!isOpen && !reopening) {
        return { status: 409, error: 'This squad was closed by its owner, so its deadline cannot be extended' };
    }
    if (newDeadline <= squad.deadline) {
        return { status: 422, error: 'The new deadline must be later than the current one' };
    }

    if (reopening) {
        try {
            await unfreezeSquadChannel(squad._id);
        } catch (error) {
            Sentry.captureException(error, { tags: { component: 'squad-extend-unfreeze' } });
            return { status: 502, error: 'Could not reopen the chat. Nothing was changed, please try again.' };
        }
    }

    // The condition repeats what we just read, so if something changed in between (another
    // extension, a close) this updates nothing instead of overwriting it.
    const updated = await Squad.findOneAndUpdate(
        isOpen
            ? { _id: squad._id, status: { $in: OPEN_STATUSES }, deadline: squad.deadline }
            : { _id: squad._id, status: 'closed', closedReason: 'deadline' },
        {
            $set: { deadline: newDeadline, ...(reopening ? { status: 'open' } : {}) },
            $unset: { reminderSentAt: '', ...(reopening ? { closedAt: '', closedReason: '' } : {}) },
        },
        { new: true }
    );
    if (!updated) {
        if (reopening) await freezeSquadChannel(squad._id).catch((e) => Sentry.captureException(e));
        return { status: 409, error: 'The squad changed while you were doing this. Reload and try again.' };
    }

    try {
        await sendSquadSystemMessage(
            squad._id,
            reopening
                ? `The owner extended the deadline to ${formatUtc(newDeadline)} and reopened the squad.`
                : `The owner moved the deadline to ${formatUtc(newDeadline)}.`
        );
    } catch (error) {
        Sentry.captureException(error, { tags: { component: 'squad-extend-notice' } });
    }
    return { squad: updated };
};

// Archiving hides a CLOSED squad from everyone's list; nothing is deleted and it can be restored.
// Only closed squads qualify, so archiving can never silently stop a running squad.
// The chat flag is set first: if Stream fails nothing has changed. The status update then requires
// the squad to still be closed, so a concurrent change updates nothing.
export const archiveSquad = async (squad, archive) => {
    const from = archive ? 'closed' : 'archived';
    if (squad.status !== from) {
        return { status: 409, error: archive ? 'Only a closed squad can be archived' : 'This squad is not archived' };
    }
    try {
        await setSquadChannelArchived(squad._id, archive);
    } catch (error) {
        Sentry.captureException(error, { tags: { component: 'squad-archive' } });
        return { status: 502, error: 'Could not update the chat. Nothing was changed, please try again.' };
    }
    const updated = await Squad.findOneAndUpdate(
        { _id: squad._id, status: from },
        { $set: { status: archive ? 'archived' : 'closed' } },
        { new: true }
    );
    if (!updated) return { status: 409, error: 'The squad changed while you were doing this. Reload and try again.' };
    return { squad: updated };
};

// Permanently deletes a CLOSED or ARCHIVED squad and everything in it. Cannot be undone.
// Order matters: the chat goes first (if that fails nothing has changed and a retry is safe),
// then the data, and the squad record LAST so a half-finished delete can simply be run again.
export const deleteSquad = async (squad) => {
    if (!['closed', 'archived'].includes(squad.status)) {
        return { status: 409, error: 'Close the squad before deleting it' };
    }
    try {
        await deleteSquadChannel(squad._id);
    } catch (error) {
        // A channel that is already gone is fine: that is what we want.
        if (error?.status !== 404 && error?.response?.status !== 404) {
            Sentry.captureException(error, { tags: { component: 'squad-delete' } });
            return { status: 502, error: 'Could not delete the chat. Nothing was changed, please try again.' };
        }
    }
    const filter = { squadId: squad._id };
    await Promise.all([
        ContextEntry.deleteMany(filter),
        ContextSummary.deleteMany(filter),
        Task.deleteMany(filter),
        Membership.deleteMany(filter),
    ]);
    await Squad.deleteOne({ _id: squad._id });
    return { deleted: true };
};
