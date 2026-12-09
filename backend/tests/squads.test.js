import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Clerk is replaced by a header naming the caller; Stream (an external paid
// service) is mocked. MongoDB is REAL (in-memory) because the permission rules
// we are testing live in database queries.
vi.mock('@clerk/express', () => ({
    clerkMiddleware: () => (req, res, next) => {
        req.auth = () => ({ userId: req.headers['x-test-user'] || null });
        next();
    },
}));

const stream = vi.hoisted(() => ({
    generateStreamToken: vi.fn((id) => `token-for-${id}`),
    upsertStreamUser: vi.fn(),
    deleteStreamUser: vi.fn(),
    createSquadChannel: vi.fn(async ({ squadId }) => `squad-${squadId}`),
    addSquadChannelMember: vi.fn(async () => {}),
    removeSquadChannelMember: vi.fn(async () => {}),
    deleteSquadChannel: vi.fn(async () => {}),
    getSquadMessage: vi.fn(async () => null),
}));
vi.mock('../src/config/stream.js', () => stream);

const { default: app } = await import('../src/app.js');
const { Squad } = await import('../src/models/squad.model.js');
const { Membership } = await import('../src/models/membership.model.js');

let mongod;
beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await Squad.init();
    await Membership.init(); // build unique indexes before tests rely on them
});
afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
});
beforeEach(async () => {
    await Squad.deleteMany({});
    await Membership.deleteMany({});
    vi.clearAllMocks();
});

const as = (user) => ({
    get: (url) => request(app).get(url).set('x-test-user', user),
    post: (url, body) => request(app).post(url).set('x-test-user', user).send(body),
    delete: (url) => request(app).delete(url).set('x-test-user', user),
});

const validSquad = () => ({
    title: 'Hackathon team',
    goal: 'Ship a demo in 48 hours',
    deadline: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    maxMembers: 3,
});

const createSquad = async (owner = 'owner') => (await as(owner).post('/api/squads', validSquad())).body.squad;

// helper: user joins with the code and the owner approves
const addMember = async (squad, user, owner = 'owner') => {
    await as(user).post('/api/squads/join', { inviteCode: squad.inviteCode });
    return as(owner).post(`/api/squads/${squad._id}/members/${user}/approve`);
};

describe('creating squads', () => {
    it('requires authentication', async () => {
        const res = await request(app).post('/api/squads').send(validSquad());
        expect(res.status).toBe(401);
    });

    it('rejects invalid input', async () => {
        const past = { ...validSquad(), deadline: new Date(Date.now() - 1000).toISOString() };
        expect((await as('owner').post('/api/squads', past)).status).toBe(400);
        expect((await as('owner').post('/api/squads', { ...validSquad(), maxMembers: 50 })).status).toBe(400);
        expect((await as('owner').post('/api/squads', { ...validSquad(), title: '' })).status).toBe(400);
    });

    it('takes the owner from the session, ignoring fields the client should not control', async () => {
        const res = await as('owner').post('/api/squads', {
            ...validSquad(),
            ownerId: 'someone_else',
            status: 'archived',
            inviteCode: 'a'.repeat(32),
        });
        expect(res.status).toBe(201);
        expect(res.body.squad.ownerId).toBe('owner');
        expect(res.body.squad.status).toBe('open');
        expect(res.body.squad.inviteCode).not.toBe('a'.repeat(32));
        expect(res.body.squad.visibility).toBe('invite_only');
    });

    it('creates the owner membership and the chat channel', async () => {
        const squad = await createSquad();
        const membership = await Membership.findOne({ squadId: squad._id, userId: 'owner' });
        expect(membership.role).toBe('owner');
        expect(membership.status).toBe('active');
        expect(stream.createSquadChannel).toHaveBeenCalledOnce();
    });

    it('leaves nothing behind if chat creation fails', async () => {
        stream.createSquadChannel.mockRejectedValueOnce(new Error('stream down'));
        const res = await as('owner').post('/api/squads', validSquad());
        expect(res.status).toBe(502);
        expect(await Squad.countDocuments()).toBe(0);
        expect(await Membership.countDocuments()).toBe(0);
    });
});

describe('reading squads', () => {
    it('hides squads from non-members (404, not 403)', async () => {
        const squad = await createSquad();
        expect((await as('stranger').get(`/api/squads/${squad._id}`)).status).toBe(404);
        expect((await as('stranger').get(`/api/squads/${squad._id}/members`)).status).toBe(404);
    });

    it('returns 400 for malformed ids instead of crashing', async () => {
        expect((await as('owner').get('/api/squads/not-an-id')).status).toBe(400);
    });

    it('shows the invite code to the owner only', async () => {
        const squad = await createSquad();
        await addMember(squad, 'alice');
        expect((await as('owner').get(`/api/squads/${squad._id}`)).body.squad.inviteCode).toBeDefined();
        expect((await as('alice').get(`/api/squads/${squad._id}`)).body.squad.inviteCode).toBeUndefined();
    });

    it('lists only my own squads', async () => {
        await createSquad('owner');
        await createSquad('other');
        const res = await as('owner').get('/api/squads');
        expect(res.body.squads).toHaveLength(1);
    });
});

describe('joining and approval', () => {
    it('rejects an unknown invite code', async () => {
        const res = await as('alice').post('/api/squads/join', { inviteCode: 'f'.repeat(32) });
        expect(res.status).toBe(404);
    });

    it('creates a pending request that does not grant access', async () => {
        const squad = await createSquad();
        const res = await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
        expect(res.status).toBe(201);
        expect((await as('alice').get(`/api/squads/${squad._id}`)).status).toBe(404);
        expect(stream.addSquadChannelMember).not.toHaveBeenCalled();
    });

    it('rejects duplicate requests', async () => {
        const squad = await createSquad();
        await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
        const again = await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
        expect(again.status).toBe(409);
    });

    it('shows pending requests to the owner but not to members', async () => {
        const squad = await createSquad();
        await addMember(squad, 'alice');
        await as('bob').post('/api/squads/join', { inviteCode: squad.inviteCode });
        const ownerView = await as('owner').get(`/api/squads/${squad._id}/members`);
        const memberView = await as('alice').get(`/api/squads/${squad._id}/members`);
        expect(ownerView.body.members.map((m) => m.userId).sort()).toEqual(['alice', 'bob', 'owner']);
        expect(memberView.body.members.map((m) => m.userId).sort()).toEqual(['alice', 'owner']);
    });

    it('lets only the owner approve, and adds the member to chat', async () => {
        const squad = await createSquad();
        await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
        await addMember(squad, 'bob');

        const byMember = await as('bob').post(`/api/squads/${squad._id}/members/alice/approve`);
        expect(byMember.status).toBe(403);

        const byOwner = await as('owner').post(`/api/squads/${squad._id}/members/alice/approve`);
        expect(byOwner.status).toBe(200);
        expect(stream.addSquadChannelMember).toHaveBeenCalledWith(expect.anything(), 'alice');
        expect((await as('alice').get(`/api/squads/${squad._id}`)).status).toBe(200);
    });

    it('refuses to approve beyond maxMembers', async () => {
        const squad = await createSquad(); // maxMembers 3: owner + 2
        await addMember(squad, 'alice');
        await addMember(squad, 'bob');
        await as('carol').post('/api/squads/join', { inviteCode: squad.inviteCode });
        const res = await as('owner').post(`/api/squads/${squad._id}/members/carol/approve`);
        expect(res.status).toBe(409);
    });

    it('reverts the approval if chat access cannot be granted', async () => {
        const squad = await createSquad();
        await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
        stream.addSquadChannelMember.mockRejectedValueOnce(new Error('stream down'));
        const res = await as('owner').post(`/api/squads/${squad._id}/members/alice/approve`);
        expect(res.status).toBe(502);
        expect((await Membership.findOne({ userId: 'alice' })).status).toBe('requested');
    });
});

describe('leaving and removal', () => {
    it('lets a member leave, and blocks rejoining', async () => {
        const squad = await createSquad();
        await addMember(squad, 'alice');
        const res = await as('alice').delete(`/api/squads/${squad._id}/members/alice`);
        expect(res.status).toBe(200);
        expect(stream.removeSquadChannelMember).toHaveBeenCalledWith(expect.anything(), 'alice');
        expect((await as('alice').get(`/api/squads/${squad._id}`)).status).toBe(404);
        const rejoin = await as('alice').post('/api/squads/join', { inviteCode: squad.inviteCode });
        expect(rejoin.status).toBe(403);
    });

    it('stops members removing other members', async () => {
        const squad = await createSquad();
        await addMember(squad, 'alice');
        await addMember(squad, 'bob');
        const res = await as('alice').delete(`/api/squads/${squad._id}/members/bob`);
        expect(res.status).toBe(403);
    });

    it('lets the owner remove a member but never the owner', async () => {
        const squad = await createSquad();
        await addMember(squad, 'alice');
        expect((await as('owner').delete(`/api/squads/${squad._id}/members/alice`)).status).toBe(200);
        expect((await as('owner').delete(`/api/squads/${squad._id}/members/owner`)).status).toBe(409);
    });

    it('keeps the member active if chat removal fails', async () => {
        const squad = await createSquad();
        await addMember(squad, 'alice');
        stream.removeSquadChannelMember.mockRejectedValueOnce(new Error('stream down'));
        const res = await as('owner').delete(`/api/squads/${squad._id}/members/alice`);
        expect(res.status).toBe(502);
        expect((await Membership.findOne({ userId: 'alice' })).status).toBe('active');
    });
});
