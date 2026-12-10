import * as Sentry from '@sentry/node';
import { Squad } from '../models/squad.model.js';
import { freezeSquadChannel } from '../config/stream.js';

const OPEN_STATUSES = ['open', 'active'];
const BATCH = 200;

// Closes a squad, once. Returns the closed squad, or the current squad if somebody
// else closed it first.
//
// The status check is part of the database update itself, so if two requests try
// to close the same squad at the same moment exactly one of them wins. Only the
// winner freezes the chat, so it is frozen once, not twice.
export const closeSquad = async (squad) => {
    const closed = await Squad.findOneAndUpdate(
        { _id: squad._id, status: { $in: OPEN_STATUSES } },
        { $set: { status: 'closed', closedAt: new Date() } },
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
