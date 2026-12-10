import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

vi.mock('@clerk/express', () => ({
    clerkMiddleware: () => (req, res, next) => {
        req.auth = () => ({ userId: req.headers['x-test-user'] || null });
        next();
    },
}));

const stream = vi.hoisted(() => ({
    generateStreamToken: vi.fn(),
    upsertStreamUser: vi.fn(),
    deleteStreamUser: vi.fn(),
    createSquadChannel: vi.fn(async ({ squadId }) => `squad-${squadId}`),
    addSquadChannelMember: vi.fn(async () => {}),
    removeSquadChannelMember: vi.fn(async () => {}),
    deleteSquadChannel: vi.fn(async () => {}),
    freezeSquadChannel: vi.fn(async () => {}),
    unfreezeSquadChannel: vi.fn(async () => {}),
    sendSquadSystemMessage: vi.fn(async () => {}),
    getSquadMessage: vi.fn(),
}));
vi.mock('../src/config/stream.js', () => stream);

const { default: app } = await import('../src/app.js');
const { Squad } = await import('../src/models/squad.model.js');
const { Membership } = await import('../src/models/membership.model.js');
const { Task } = await import('../src/models/task.model.js');
const { sendDueReminders } = await import('../src/services/reminder.service.js');
const { closeExpiredSquads } = await import('../src/services/squadLifecycle.service.js');

let mongod;
beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([Squad.init(), Membership.init(), Task.init()]);
});
afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});
beforeEach(async () => {
    await Promise.all([Squad.deleteMany({}), Membership.deleteMany({}), Task.deleteMany({})]);
    vi.clearAllMocks();
});

const H = 3600 * 1000;
const in_ = (hours) => new Date(Date.now() + hours * H);
const as = (user) => ({
    get: (url) => request(app).get(url).set('x-test-user', user),
    post: (url, body) => request(app).post(url).set('x-test-user', user).send(body),
});
const makeSquad = async () => {
    const res = await as('owner').post('/api/squads', { title: 'Hack', goal: 'Ship', deadline: in_(48).toISOString() });
    const squad = res.body.squad;
    await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
    await as('owner').post(`/api/squads/${squad._id}/members/alice/approve`);
    return squad;
};
const extend = (user, squad, deadline) => as(user).post(`/api/squads/${squad._id}/extend`, { deadline });
const stored = (squad) => Squad.findById(squad._id);
// Simulates time passing: the deadline moves into the past.
const expire = (squad) => Squad.updateOne({ _id: squad._id }, { deadline: new Date(Date.now() - 1000) });

describe('extending an open squad', () => {
    it('moves the deadline, tells the chat, and re-arms the reminder', async () => {
        const squad = await makeSquad();
        await Squad.updateOne({ _id: squad._id }, { reminderSentAt: new Date() });
        const to = in_(100);
        const res = await extend('owner', squad, to.toISOString());
        expect(res.status).toBe(200);
        expect(new Date(res.body.squad.deadline).getTime()).toBe(to.getTime());
        const row = await stored(squad);
        expect(row.status).toBe('open');
        expect(row.reminderSentAt).toBeFalsy();
        expect(stream.sendSquadSystemMessage).toHaveBeenCalledTimes(1);
        expect(stream.sendSquadSystemMessage.mock.calls[0][1]).toContain('moved the deadline');
        expect(stream.unfreezeSquadChannel).not.toHaveBeenCalled();
    });

    it('only lets the owner: members get 403, strangers 404, and nothing changes', async () => {
        const squad = await makeSquad();
        const before = (await stored(squad)).deadline.getTime();
        expect((await extend('alice', squad, in_(100).toISOString())).status).toBe(403);
        expect((await extend('stranger', squad, in_(100).toISOString())).status).toBe(404);
        expect((await stored(squad)).deadline.getTime()).toBe(before);
        expect(stream.sendSquadSystemMessage).not.toHaveBeenCalled();
    });

    it('rejects a deadline that is not later, in the past, beyond a year, or not a date', async () => {
        const squad = await makeSquad();
        const current = (await stored(squad)).deadline;
        expect((await extend('owner', squad, current.toISOString())).status).toBe(422); // same
        expect((await extend('owner', squad, in_(24).toISOString())).status).toBe(422); // earlier than current (48h)
        expect((await extend('owner', squad, in_(-5).toISOString())).status).toBe(400); // past
        expect((await extend('owner', squad, in_(24 * 400).toISOString())).status).toBe(400); // > 1 year
        expect((await extend('owner', squad, 'tomorrow-ish')).status).toBe(400);
        expect((await as('owner').post(`/api/squads/${squad._id}/extend`, {})).status).toBe(400);
        expect((await stored(squad)).deadline.getTime()).toBe(current.getTime());
    });

    it('gives the new deadline its own reminder', async () => {
        const squad = await makeSquad();
        // reminder already sent for the old deadline
        await Squad.updateOne({ _id: squad._id }, { reminderSentAt: new Date() });
        await extend('owner', squad, in_(60).toISOString());
        stream.sendSquadSystemMessage.mockClear();
        // 61 hours after creation is within 24h of the new 60h deadline? use a clock near the new deadline
        const row = await stored(squad);
        const result = await sendDueReminders(new Date(row.deadline.getTime() - 20 * H));
        expect(result.sent).toBe(1);
    });
});

describe('extending a squad that closed because time ran out', () => {
    const closedByDeadline = async () => {
        const squad = await makeSquad();
        await as('alice').post(`/api/squads/${squad._id}/tasks`, { title: 'Build' }); // works while open
        await expire(squad);
        await closeExpiredSquads(); // what the 15-minute job does
        expect((await stored(squad)).status).toBe('closed');
        expect((await stored(squad)).closedReason).toBe('deadline');
        stream.sendSquadSystemMessage.mockClear();
        return squad;
    };

    it('reopens it: status, chat and the rest all work again', async () => {
        const squad = await closedByDeadline();
        expect((await as('alice').post(`/api/squads/${squad._id}/tasks`, { title: 'late' })).status).toBe(409);

        const res = await extend('owner', squad, in_(30).toISOString());
        expect(res.status).toBe(200);
        expect(res.body.squad.status).toBe('open');
        const row = await stored(squad);
        expect(row.closedAt).toBeFalsy();
        expect(row.closedReason).toBeFalsy();
        expect(stream.unfreezeSquadChannel).toHaveBeenCalledTimes(1);
        expect(stream.sendSquadSystemMessage.mock.calls[0][1]).toContain('reopened');
        expect((await as('alice').post(`/api/squads/${squad._id}/tasks`, { title: 'now fine' })).status).toBe(201);
    });

    it('is not closed again by the next sweep', async () => {
        const squad = await closedByDeadline();
        await extend('owner', squad, in_(30).toISOString());
        expect(await closeExpiredSquads()).toEqual({ found: 0, closed: 0 });
        expect((await stored(squad)).status).toBe('open');
    });

    it('reopens even when nobody had opened the squad since the deadline passed', async () => {
        const squad = await makeSquad();
        await expire(squad); // still "open" in the database
        const res = await extend('owner', squad, in_(30).toISOString());
        expect(res.status).toBe(200);
        expect(res.body.squad.status).toBe('open');
    });

    it('changes nothing and says so if the chat cannot be unfrozen', async () => {
        const squad = await closedByDeadline();
        stream.unfreezeSquadChannel.mockRejectedValueOnce(new Error('stream down'));
        const res = await extend('owner', squad, in_(30).toISOString());
        expect(res.status).toBe(502);
        expect((await stored(squad)).status).toBe('closed');
        expect(stream.sendSquadSystemMessage).not.toHaveBeenCalled();
        // and a retry works
        expect((await extend('owner', squad, in_(30).toISOString())).status).toBe(200);
    });
});

describe('squads the owner closed by hand', () => {
    it('cannot be extended or reopened', async () => {
        const squad = await makeSquad();
        await as('owner').post(`/api/squads/${squad._id}/close`);
        expect((await stored(squad)).closedReason).toBe('owner');
        const res = await extend('owner', squad, in_(100).toISOString());
        expect(res.status).toBe(409);
        expect((await stored(squad)).status).toBe('closed');
        expect(stream.unfreezeSquadChannel).not.toHaveBeenCalled();
    });

    it('stay closed for squads closed before reasons were recorded (no reason = treated as the owner)', async () => {
        const squad = await makeSquad();
        await Squad.collection.updateOne({ _id: new mongoose.Types.ObjectId(squad._id) }, { $set: { status: 'closed' } });
        expect((await extend('owner', squad, in_(100).toISOString())).status).toBe(409);
    });

    it('stay closed even if their deadline passes afterwards', async () => {
        const squad = await makeSquad();
        await as('owner').post(`/api/squads/${squad._id}/close`);
        await expire(squad);
        expect((await extend('owner', squad, in_(100).toISOString())).status).toBe(409);
    });
});
