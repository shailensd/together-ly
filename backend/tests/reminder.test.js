import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const stream = vi.hoisted(() => ({
    sendSquadSystemMessage: vi.fn(async () => {}),
}));
vi.mock('../src/config/stream.js', () => stream);

const { Squad } = await import('../src/models/squad.model.js');
const { Task } = await import('../src/models/task.model.js');
const { sendDueReminders, reminderLeadMs, buildReminderText } = await import('../src/services/reminder.service.js');

let mongod;
beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([Squad.init(), Task.init()]);
});
afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});
beforeEach(async () => {
    await Promise.all([Squad.deleteMany({}), Task.deleteMany({})]);
    vi.clearAllMocks();
});

const H = 3600 * 1000;
const START = new Date('2026-12-01T00:00:00Z');
const at = (hoursAfterStart) => new Date(START.getTime() + hoursAfterStart * H);

// A squad that lives for `hours`, starting at START.
const makeSquad = async (hours, over = {}) => {
    const squad = await Squad.create({ ownerId: 'owner', title: 'Hack', goal: 'Ship', deadline: at(hours), ...over });
    await Squad.collection.updateOne({ _id: squad._id }, { $set: { createdAt: START } });
    return squad;
};

describe('when the reminder goes out', () => {
    it('is 24 hours before for long squads and half the lifetime for short ones, and none under 2 hours', () => {
        const squad = (hours) => ({ createdAt: START, deadline: at(hours) });
        expect(reminderLeadMs(squad(48))).toBe(24 * H);
        expect(reminderLeadMs(squad(24 * 90))).toBe(24 * H);
        expect(reminderLeadMs(squad(10))).toBe(5 * H);
        expect(reminderLeadMs(squad(2))).toBe(1 * H);
        expect(reminderLeadMs(squad(1.9))).toBeNull();
        expect(reminderLeadMs(squad(1))).toBeNull();
    });

    it('a 48-hour squad is reminded 24 hours before the end, not earlier', async () => {
        const squad = await makeSquad(48);
        expect((await sendDueReminders(at(23))).sent).toBe(0); // 25h left
        expect(stream.sendSquadSystemMessage).not.toHaveBeenCalled();
        expect((await sendDueReminders(at(24.5))).sent).toBe(1); // 23.5h left
        expect(stream.sendSquadSystemMessage).toHaveBeenCalledWith(squad._id, expect.stringContaining('about 24 hours'));
    });

    it('a 10-hour squad is reminded at the halfway point, not 24 hours before (which was before it started)', async () => {
        await makeSquad(10);
        expect((await sendDueReminders(at(4))).sent).toBe(0); // 6h left
        expect((await sendDueReminders(at(5.5))).sent).toBe(1); // 4.5h left
        expect(stream.sendSquadSystemMessage.mock.calls[0][1]).toContain('about 5 hours');
    });

    it('a squad shorter than 2 hours never gets one', async () => {
        await makeSquad(1);
        expect((await sendDueReminders(at(0.9))).due).toBe(0);
        expect(stream.sendSquadSystemMessage).not.toHaveBeenCalled();
    });

    it('is not sent for a squad that was closed early, even when it would otherwise be due', async () => {
        await makeSquad(48, { status: 'closed' });
        expect((await sendDueReminders(at(30))).due).toBe(0); // hour 30 of 48 is when it would be due
        expect(stream.sendSquadSystemMessage).not.toHaveBeenCalled();
    });

    it('is not sent once the deadline has passed', async () => {
        await makeSquad(48);
        expect((await sendDueReminders(at(49))).due).toBe(0);
        expect(stream.sendSquadSystemMessage).not.toHaveBeenCalled();
    });
});

describe('sending exactly once', () => {
    it('sends once across repeated runs', async () => {
        const squad = await makeSquad(48);
        for (let i = 0; i < 4; i++) await sendDueReminders(at(30 + i * 0.25));
        expect(stream.sendSquadSystemMessage).toHaveBeenCalledTimes(1);
        expect((await Squad.findById(squad._id)).reminderSentAt).toBeTruthy();
    });

    it('sends once even when two runs overlap', async () => {
        await makeSquad(48);
        await Promise.all([sendDueReminders(at(30)), sendDueReminders(at(30)), sendDueReminders(at(30))]);
        expect(stream.sendSquadSystemMessage).toHaveBeenCalledTimes(1);
    });

    it('tries again on the next run if the message could not be sent', async () => {
        const squad = await makeSquad(48);
        stream.sendSquadSystemMessage.mockRejectedValueOnce(new Error('stream down'));
        expect(await sendDueReminders(at(30))).toEqual({ due: 1, sent: 0 });
        expect((await Squad.findById(squad._id)).reminderSentAt).toBeFalsy();
        expect(await sendDueReminders(at(30.25))).toEqual({ due: 1, sent: 1 });
        expect(stream.sendSquadSystemMessage).toHaveBeenCalledTimes(2);
    });

    it('handles several squads in one run, each in its own chat', async () => {
        const a = await makeSquad(48);
        const b = await makeSquad(10);
        await makeSquad(500); // far from its deadline
        const result = await sendDueReminders(at(30));
        expect(result.sent).toBe(1); // only the 48h squad is due at hour 30; the 10h squad has ended
        expect(stream.sendSquadSystemMessage.mock.calls[0][0].toString()).toBe(a._id.toString());
        const later = await sendDueReminders(at(5.5 - 0)); // hour 5.5: the 10h squad is due, the 48h one already sent
        expect(later.sent).toBe(1);
        expect(stream.sendSquadSystemMessage.mock.calls[1][0].toString()).toBe(b._id.toString());
    });
});

describe('what the message says', () => {
    it('counts the tasks that are not done', async () => {
        const squad = await makeSquad(48);
        await Task.create([
            { squadId: squad._id, title: 'a', createdBy: 'owner', status: 'todo' },
            { squadId: squad._id, title: 'b', createdBy: 'owner', status: 'doing' },
            { squadId: squad._id, title: 'c', createdBy: 'owner', status: 'done' },
        ]);
        await sendDueReminders(at(30));
        expect(stream.sendSquadSystemMessage.mock.calls[0][1]).toContain('2 tasks not done yet');
    });

    it('says so when everything is done, and says nothing about tasks when there are none', () => {
        expect(buildReminderText({ msLeft: 5 * H, totalTasks: 3, openTasks: 0 })).toContain('Every task on the board is done');
        expect(buildReminderText({ msLeft: 5 * H, totalTasks: 0, openTasks: 0 })).not.toMatch(/task/i);
        expect(buildReminderText({ msLeft: 1 * H, totalTasks: 1, openTasks: 1 })).toContain('1 task not done yet');
    });

    it('uses minutes under an hour and the real time left, not a fixed 24 hours', () => {
        expect(buildReminderText({ msLeft: 40 * 60000, totalTasks: 0, openTasks: 0 })).toContain('about 40 minutes');
        expect(buildReminderText({ msLeft: 5 * H, totalTasks: 0, openTasks: 0 })).toContain('about 5 hours');
    });
});
