import * as Sentry from '@sentry/node';
import { Squad } from '../models/squad.model.js';
import { Task } from '../models/task.model.js';
import { sendSquadSystemMessage } from '../config/stream.js';

const HOUR_MS = 60 * 60 * 1000;
const MAX_LEAD_MS = 24 * HOUR_MS;
// A squad shorter than this gets no reminder: its countdown is always on screen.
export const MIN_SQUAD_LIFETIME_MS = 2 * HOUR_MS;
const BATCH = 200;

// How long before the deadline the reminder goes out: 24 hours, or half of the
// squad's whole lifetime if that is shorter. A 2-day squad is reminded a day
// before the end; a 10-hour squad at the halfway point (5 hours before the end).
// Returns null for a squad too short to need one.
export const reminderLeadMs = (squad) => {
    const lifetime = squad.deadline.getTime() - squad.createdAt.getTime();
    if (lifetime < MIN_SQUAD_LIFETIME_MS) return null;
    return Math.min(MAX_LEAD_MS, lifetime / 2);
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// "about 5 hours" or "about 40 minutes", from the time actually left when it is sent
// (the job runs every 15 minutes, so this is close to, not exactly, the planned lead).
const timeLeft = (ms) => (ms >= HOUR_MS ? `about ${plural(Math.round(ms / HOUR_MS), 'hour')}` : `about ${plural(Math.max(1, Math.round(ms / 60000)), 'minute')}`);

export const buildReminderText = ({ msLeft, totalTasks, openTasks }) => {
    const parts = [`Reminder: ${timeLeft(msLeft)} left until the deadline.`];
    if (totalTasks > 0) {
        parts.push(openTasks > 0 ? `${plural(openTasks, 'task')} not done yet.` : 'Every task on the board is done.');
    }
    return parts.join(' ');
};

// Posts the reminder for every squad that is due one. Safe to run as often as you like.
//
// A squad is "claimed" with an atomic update BEFORE the message is sent, so two
// overlapping runs cannot both send it. If sending fails the claim is released and
// the next run tries again.
export const sendDueReminders = async (now = new Date()) => {
    // The database only narrows to squads ending within the next 24 hours (no reminder is ever
    // due earlier than that); reminderLeadMs then decides, so the rule lives in one place.
    const candidates = await Squad.find({
        status: { $in: ['open', 'active'] },
        reminderSentAt: null,
        deadline: { $gt: now, $lte: new Date(now.getTime() + MAX_LEAD_MS) },
    }).limit(BATCH);
    const due = candidates.filter((squad) => {
        const lead = reminderLeadMs(squad);
        return lead !== null && squad.deadline.getTime() - lead <= now.getTime();
    });

    let sent = 0;
    for (const squad of due) {
        const claimed = await Squad.findOneAndUpdate(
            { _id: squad._id, status: { $in: ['open', 'active'] }, reminderSentAt: null },
            { $set: { reminderSentAt: now } }
        );
        if (!claimed) continue; // another run got it first

        try {
            const [totalTasks, openTasks] = await Promise.all([
                Task.countDocuments({ squadId: squad._id }),
                Task.countDocuments({ squadId: squad._id, status: { $ne: 'done' } }),
            ]);
            await sendSquadSystemMessage(squad._id, buildReminderText({ msLeft: squad.deadline - now, totalTasks, openTasks }));
            sent++;
        } catch (error) {
            Sentry.captureException(error, { tags: { component: 'deadline-reminder' } });
            await Squad.updateOne({ _id: squad._id }, { $set: { reminderSentAt: null } });
        }
    }
    return { due: due.length, sent };
};
