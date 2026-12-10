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
    getSquadMessage: vi.fn(),
}));
vi.mock('../src/config/stream.js', () => stream);

const { default: app } = await import('../src/app.js');
const { Squad } = await import('../src/models/squad.model.js');
const { Membership } = await import('../src/models/membership.model.js');
const { Task } = await import('../src/models/task.model.js');
const { ContextEntry } = await import('../src/models/contextEntry.model.js');
const { closeIfExpired, closeExpiredSquads } = await import('../src/services/squadLifecycle.service.js');

let mongod;
beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Promise.all([Squad.init(), Membership.init(), Task.init(), ContextEntry.init()]);
});
afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});
beforeEach(async () => {
    await Promise.all([Squad.deleteMany({}), Membership.deleteMany({}), Task.deleteMany({}), ContextEntry.deleteMany({})]);
    vi.clearAllMocks();
});

const as = (user) => ({
    get: (url) => request(app).get(url).set('x-test-user', user),
    post: (url, body) => request(app).post(url).set('x-test-user', user).send(body),
});

const makeSquad = async () => {
    const res = await as('owner').post('/api/squads', {
        title: 'Hack team', goal: 'Ship it', deadline: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    });
    const squad = res.body.squad;
    await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
    await as('owner').post(`/api/squads/${squad._id}/members/alice/approve`);
    return squad;
};
// The API refuses a past deadline when creating, so time passing is simulated in the database.
const expire = (squad) => Squad.updateOne({ _id: squad._id }, { deadline: new Date(Date.now() - 1000) });
const stored = (squad) => Squad.findById(squad._id);

describe('closing when the deadline passes', () => {
    it('leaves a squad with a future deadline open and the chat unfrozen', async () => {
        const squad = await makeSquad();
        await as('alice').get(`/api/squads/${squad._id}`);
        expect((await stored(squad)).status).toBe('open');
        expect(stream.freezeSquadChannel).not.toHaveBeenCalled();
    });

    it('closes the squad the first time a member touches it after the deadline, and freezes the chat', async () => {
        const squad = await makeSquad();
        await expire(squad);
        const res = await as('alice').get(`/api/squads/${squad._id}`);
        expect(res.body.squad.status).toBe('closed');
        const row = await stored(squad);
        expect(row.status).toBe('closed');
        expect(row.closedAt).toBeTruthy();
        expect(stream.freezeSquadChannel).toHaveBeenCalledTimes(1);
    });

    it('does not freeze twice when the squad is read again or by several people at once', async () => {
        const squad = await makeSquad();
        await expire(squad);
        await Promise.all([
            as('alice').get(`/api/squads/${squad._id}`),
            as('owner').get(`/api/squads/${squad._id}`),
            as('alice').get(`/api/squads/${squad._id}/tasks`),
        ]);
        await as('owner').get(`/api/squads/${squad._id}`);
        expect(stream.freezeSquadChannel).toHaveBeenCalledTimes(1);
    });

    it('does not let a stranger trigger the close or learn that the squad exists', async () => {
        const squad = await makeSquad();
        await expire(squad);
        expect((await as('stranger').get(`/api/squads/${squad._id}`)).status).toBe(404);
        expect((await stored(squad)).status).toBe('open');
        expect(stream.freezeSquadChannel).not.toHaveBeenCalled();
    });

    it('still closes the squad when the chat cannot be frozen', async () => {
        const squad = await makeSquad();
        await expire(squad);
        stream.freezeSquadChannel.mockRejectedValueOnce(new Error('stream down'));
        const res = await as('alice').get(`/api/squads/${squad._id}`);
        expect(res.status).toBe(200);
        expect((await stored(squad)).status).toBe('closed');
    });

    it('makes tasks, context and joining read-only after the deadline, with no manual status change', async () => {
        const squad = await makeSquad();
        const taskId = (await as('alice').post(`/api/squads/${squad._id}/tasks`, { title: 'Build' })).body.task.id;
        await expire(squad);

        expect((await as('alice').post(`/api/squads/${squad._id}/tasks`, { title: 'late' })).status).toBe(409);
        expect((await as('alice').get(`/api/squads/${squad._id}/tasks`)).body.tasks).toHaveLength(1);
        expect(taskId).toBeTruthy();
        expect((await as('alice').post(`/api/squads/${squad._id}/context`, { messageId: 'm1' })).status).toBe(409);
        expect((await as('alice').post(`/api/squads/${squad._id}/summary/generate`)).status).toBe(409);
        // the invite code of an expired squad no longer works
        const join = await as('newcomer').post('/api/squads/join', { inviteCode: squad.inviteCode });
        expect(join.status).toBe(409);
        expect(await Membership.countDocuments({ squadId: squad._id, userId: 'newcomer' })).toBe(0);
    });

    it('refuses a join with the invite code of an expired squad even if no member has touched it since', async () => {
        const squad = await makeSquad();
        await expire(squad);
        // Nobody has read the squad yet, so its stored status is still "open".
        expect((await stored(squad)).status).toBe('open');
        const join = await as('newcomer').post('/api/squads/join', { inviteCode: squad.inviteCode });
        expect(join.status).toBe(409);
        expect(await Membership.countDocuments({ squadId: squad._id, userId: 'newcomer' })).toBe(0);
    });

    it('shows closed in the member\'s squad list', async () => {
        const squad = await makeSquad();
        await expire(squad);
        const list = await as('alice').get('/api/squads');
        expect(list.body.squads[0].status).toBe('closed');
        expect((await stored(squad)).status).toBe('closed');
    });

    it('never reopens or re-closes a squad that is already closed', async () => {
        const squad = await makeSquad();
        await Squad.updateOne({ _id: squad._id }, { status: 'archived' });
        const result = await closeIfExpired(await stored(squad), new Date(Date.now() + 1e10));
        expect(result.status).toBe('archived');
        expect(stream.freezeSquadChannel).not.toHaveBeenCalled();
    });
});

describe('closing by hand', () => {
    it('lets only the owner close: members get 403, strangers 404', async () => {
        const squad = await makeSquad();
        expect((await as('alice').post(`/api/squads/${squad._id}/close`)).status).toBe(403);
        expect((await as('stranger').post(`/api/squads/${squad._id}/close`)).status).toBe(404);
        expect((await stored(squad)).status).toBe('open');
    });

    it('closes, freezes the chat, locks the squad, and cannot be done twice', async () => {
        const squad = await makeSquad();
        const res = await as('owner').post(`/api/squads/${squad._id}/close`);
        expect(res.status).toBe(200);
        expect(res.body.squad.status).toBe('closed');
        expect(stream.freezeSquadChannel).toHaveBeenCalledTimes(1);

        expect((await as('alice').post(`/api/squads/${squad._id}/tasks`, { title: 'x' })).status).toBe(409);
        expect((await as('owner').post(`/api/squads/${squad._id}/close`)).status).toBe(409);
        expect(stream.freezeSquadChannel).toHaveBeenCalledTimes(1);
    });

    it('keeps everything readable and lets members still leave', async () => {
        const squad = await makeSquad();
        await as('alice').post(`/api/squads/${squad._id}/tasks`, { title: 'Build' });
        await as('owner').post(`/api/squads/${squad._id}/close`);
        expect((await as('alice').get(`/api/squads/${squad._id}/tasks`)).body.tasks).toHaveLength(1);
        expect((await as('alice').get(`/api/squads/${squad._id}/context`)).status).toBe(200);
        const leave = await request(app).delete(`/api/squads/${squad._id}/members/alice`).set('x-test-user', 'alice');
        expect(leave.status).toBe(200);
    });
});

describe('the scheduled sweep', () => {
    it('closes and freezes expired squads that nobody has opened, and leaves live ones alone', async () => {
        const expired = await makeSquad();
        const live = await makeSquad();
        await expire(expired);
        // nobody has read it: still "open" in the database
        expect((await stored(expired)).status).toBe('open');

        const result = await closeExpiredSquads();
        expect(result).toEqual({ found: 1, closed: 1 });
        expect((await stored(expired)).status).toBe('closed');
        expect((await stored(live)).status).toBe('open');
        expect(stream.freezeSquadChannel).toHaveBeenCalledTimes(1);
        expect(String(stream.freezeSquadChannel.mock.calls[0][0])).toBe(expired._id);
    });

    it('does nothing the second time, and does not freeze a squad a member just closed', async () => {
        const squad = await makeSquad();
        await expire(squad);
        await as('alice').get(`/api/squads/${squad._id}`); // closes it first
        expect(await closeExpiredSquads()).toEqual({ found: 0, closed: 0 });
        expect(stream.freezeSquadChannel).toHaveBeenCalledTimes(1);
    });

    it('closes each squad once when the sweep overlaps itself and a member', async () => {
        const squad = await makeSquad();
        await expire(squad);
        await Promise.all([closeExpiredSquads(), closeExpiredSquads(), as('alice').get(`/api/squads/${squad._id}`)]);
        expect(stream.freezeSquadChannel).toHaveBeenCalledTimes(1);
    });

    it('ignores squads already closed by the owner', async () => {
        const squad = await makeSquad();
        await as('owner').post(`/api/squads/${squad._id}/close`);
        await expire(squad);
        expect(await closeExpiredSquads()).toEqual({ found: 0, closed: 0 });
    });
});
