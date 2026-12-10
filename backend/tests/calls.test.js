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
    setSquadChannelArchived: vi.fn(async () => {}),
    sendSquadSystemMessage: vi.fn(async () => {}),
    getSquadMessage: vi.fn(),
}));
vi.mock('../src/config/stream.js', () => stream);

const { default: app } = await import('../src/app.js');
const { Squad } = await import('../src/models/squad.model.js');
const { Membership } = await import('../src/models/membership.model.js');
const { Task } = await import('../src/models/task.model.js');
const video = await import('../src/config/streamVideo.js');
const { ContextEntry } = await import('../src/models/contextEntry.model.js');
const { ContextSummary } = await import('../src/models/contextSummary.model.js');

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
    await Promise.all([Squad.deleteMany({}), Membership.deleteMany({}), Task.deleteMany({}), ContextEntry.deleteMany({}), ContextSummary.deleteMany({})]);
    vi.clearAllMocks();
});

const H = 3600 * 1000;
const as = (user) => ({
    post: (url, body) => request(app).post(url).set('x-test-user', user).send(body),
    del: (url) => request(app).delete(url).set('x-test-user', user),
});
const makeSquad = async () => {
    const res = await as('owner').post('/api/squads', {
        title: 'Hack', goal: 'Ship', deadline: new Date(Date.now() + 48 * H).toISOString(),
    });
    const squad = res.body.squad;
    await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
    await as('owner').post(`/api/squads/${squad._id}/members/alice/approve`);
    return squad;
};

describe('joining a squad call', () => {
    it('gives members a call room, and registers them as call members', async () => {
        const squad = await makeSquad();
        const res = await as('alice').post(`/api/squads/${squad._id}/call`);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ callType: 'squad', callId: `squad-${squad._id}` });
        expect(video.ensureSquadCall).toHaveBeenCalledWith(expect.anything(), 'alice', undefined);
        expect(String(video.ensureSquadCall.mock.calls[0][0])).toBe(String(squad._id));
    });

    it('turns strangers away with 404 and never touches the call room', async () => {
        const squad = await makeSquad();
        expect((await as('stranger').post(`/api/squads/${squad._id}/call`)).status).toBe(404);
        expect(video.ensureSquadCall).not.toHaveBeenCalled();
    });

    it('turns away people who only asked to join, and people who were removed', async () => {
        const squad = await makeSquad();
        await as('bob').post('/api/squads/join', { inviteCode: squad.inviteCode });
        expect((await as('bob').post(`/api/squads/${squad._id}/call`)).status).toBe(404);
        await as('owner').del(`/api/squads/${squad._id}/members/alice`);
        expect((await as('alice').post(`/api/squads/${squad._id}/call`)).status).toBe(404);
        expect(video.ensureSquadCall).not.toHaveBeenCalled();
    });

    it('is not available once the squad is closed', async () => {
        const squad = await makeSquad();
        await as('owner').post(`/api/squads/${squad._id}/close`);
        expect((await as('alice').post(`/api/squads/${squad._id}/call`)).status).toBe(409);
        expect(video.ensureSquadCall).not.toHaveBeenCalled();
    });

    it('reports a Stream failure instead of crashing', async () => {
        const squad = await makeSquad();
        video.ensureSquadCall.mockRejectedValueOnce(new Error('stream down'));
        expect((await as('alice').post(`/api/squads/${squad._id}/call`)).status).toBe(502);
    });

    it('removes someone from the call room when they are removed from the squad', async () => {
        const squad = await makeSquad();
        await as('owner').del(`/api/squads/${squad._id}/members/alice`);
        expect(video.removeCallMember).toHaveBeenCalledTimes(1);
        expect(video.removeCallMember.mock.calls[0][1]).toBe('alice');
    });

    it('lets a member leave even when the call room cannot be updated', async () => {
        const squad = await makeSquad();
        video.removeCallMember.mockRejectedValueOnce(new Error('stream down'));
        expect((await as('alice').del(`/api/squads/${squad._id}/members/alice`)).status).toBe(200);
    });
});

describe('ringing teammates', () => {
    it('starts a new call and rings every active member, from the database', async () => {
        const squad = await makeSquad();
        await as('bob').post('/api/squads/join', { inviteCode: squad.inviteCode }); // pending: must not be rung
        const res = await as('alice').post(`/api/squads/${squad._id}/call`, { ring: true, audioOnly: true });
        expect(res.status).toBe(200);
        expect(res.body.callType).toBe('squad');
        expect(res.body.audioOnly).toBe(true);
        const [, callerId, memberIds, options] = video.ringSquadCall.mock.calls[0];
        expect(callerId).toBe('alice');
        expect([...memberIds].sort()).toEqual(['alice', 'owner']);
        expect(options).toEqual({ audioOnly: true });
    });

    it('is a video call unless audioOnly is set', async () => {
        const squad = await makeSquad();
        await as('owner').post(`/api/squads/${squad._id}/call`, { ring: true });
        expect(video.ringSquadCall.mock.calls[0][3]).toEqual({ audioOnly: false });
    });

    it('never rings for strangers, pending people or removed people', async () => {
        const squad = await makeSquad();
        await as('bob').post('/api/squads/join', { inviteCode: squad.inviteCode });
        expect((await as('stranger').post(`/api/squads/${squad._id}/call`, { ring: true })).status).toBe(404);
        expect((await as('bob').post(`/api/squads/${squad._id}/call`, { ring: true })).status).toBe(404);
        await as('owner').del(`/api/squads/${squad._id}/members/alice`);
        expect((await as('alice').post(`/api/squads/${squad._id}/call`, { ring: true })).status).toBe(404);
        expect(video.ringSquadCall).not.toHaveBeenCalled();
    });

    it('does not ring for a closed squad', async () => {
        const squad = await makeSquad();
        await as('owner').post(`/api/squads/${squad._id}/close`);
        expect((await as('alice').post(`/api/squads/${squad._id}/call`, { ring: true })).status).toBe(409);
        expect(video.ringSquadCall).not.toHaveBeenCalled();
    });

    it('lets a member join a call by id, but only calls that belong to this squad', async () => {
        const squad = await makeSquad();
        const other = await makeSquad();
        const own = `squad-${squad._id}-0123456789`;
        const ok = await as('alice').post(`/api/squads/${squad._id}/call`, { callId: own });
        expect(ok.status, JSON.stringify(ok.body)).toBe(200);
        expect(ok.body.callId).toBe(own);
        expect(video.ensureSquadCall.mock.calls[0][2]).toBe(own);

        video.ensureSquadCall.mockClear();
        for (const callId of [`squad-${other._id}-0123456789`, `squad-${other._id}`, 'default', `squad-${squad._id}-XYZ`]) {
            expect((await as('alice').post(`/api/squads/${squad._id}/call`, { callId })).status).toBe(422);
        }
        expect(video.ensureSquadCall).not.toHaveBeenCalled();
    });

    it('reports a Stream failure when ringing', async () => {
        const squad = await makeSquad();
        video.ringSquadCall.mockRejectedValueOnce(new Error('stream down'));
        expect((await as('owner').post(`/api/squads/${squad._id}/call`, { ring: true })).status).toBe(502);
    });
});

