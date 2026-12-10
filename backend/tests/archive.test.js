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
    get: (url) => request(app).get(url).set('x-test-user', user),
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
const closed = async () => {
    const squad = await makeSquad();
    await as('owner').post(`/api/squads/${squad._id}/close`);
    return squad;
};
const row = (squad) => Squad.findById(squad._id);
const fill = (squad) =>
    Promise.all([
        Task.create({ squadId: squad._id, title: 't', createdBy: 'owner' }),
        ContextEntry.collection.insertOne({ squadId: new mongoose.Types.ObjectId(squad._id), type: 'note', text: 'x' }),
        ContextSummary.collection.insertOne({ squadId: new mongoose.Types.ObjectId(squad._id), status: 'accepted' }),
    ]);

describe('archiving', () => {
    it('hides a closed squad and can be restored', async () => {
        const squad = await closed();
        const res = await as('owner').post(`/api/squads/${squad._id}/archive`);
        expect(res.status).toBe(200);
        expect((await row(squad)).status).toBe('archived');
        expect(stream.setSquadChannelArchived).toHaveBeenCalledWith(expect.anything(), true);

        const back = await as('owner').post(`/api/squads/${squad._id}/unarchive`);
        expect(back.status).toBe(200);
        expect((await row(squad)).status).toBe('closed');
        expect(stream.setSquadChannelArchived).toHaveBeenLastCalledWith(expect.anything(), false);
    });

    it('refuses a running squad, so a live squad is never silently stopped', async () => {
        const squad = await makeSquad();
        expect((await as('owner').post(`/api/squads/${squad._id}/archive`)).status).toBe(409);
        expect((await row(squad)).status).toBe('open');
        expect(stream.setSquadChannelArchived).not.toHaveBeenCalled();
    });

    it('is owner only: members 403, strangers 404', async () => {
        const squad = await closed();
        expect((await as('alice').post(`/api/squads/${squad._id}/archive`)).status).toBe(403);
        expect((await as('stranger').post(`/api/squads/${squad._id}/archive`)).status).toBe(404);
        expect((await row(squad)).status).toBe('closed');
    });

    it('changes nothing if the chat cannot be updated', async () => {
        const squad = await closed();
        stream.setSquadChannelArchived.mockRejectedValueOnce(new Error('stream down'));
        expect((await as('owner').post(`/api/squads/${squad._id}/archive`)).status).toBe(502);
        expect((await row(squad)).status).toBe('closed');
    });

    it('unarchive refuses a squad that is not archived', async () => {
        const squad = await closed();
        expect((await as('owner').post(`/api/squads/${squad._id}/unarchive`)).status).toBe(409);
    });

    it('an archived squad stays read-only and cannot be extended', async () => {
        const squad = await closed();
        await as('owner').post(`/api/squads/${squad._id}/archive`);
        expect((await as('alice').post(`/api/squads/${squad._id}/tasks`, { title: 'x' })).status).toBe(409);
        const far = new Date(Date.now() + 100 * H).toISOString();
        expect((await as('owner').post(`/api/squads/${squad._id}/extend`, { deadline: far })).status).toBe(409);
    });
});

describe('deleting', () => {
    it('removes the squad, its data and its chat, for good', async () => {
        const squad = await closed();
        await fill(squad);
        const res = await as('owner').del(`/api/squads/${squad._id}`);
        expect(res.status).toBe(204);
        expect(stream.deleteSquadChannel).toHaveBeenCalledTimes(1);
        expect(await row(squad)).toBeNull();
        for (const model of [Task, ContextEntry, ContextSummary, Membership]) {
            expect(await model.countDocuments({ squadId: squad._id })).toBe(0);
        }
        expect((await as('owner').get(`/api/squads/${squad._id}`)).status).toBe(404);
    });

    it('works on an archived squad too', async () => {
        const squad = await closed();
        await as('owner').post(`/api/squads/${squad._id}/archive`);
        expect((await as('owner').del(`/api/squads/${squad._id}`)).status).toBe(204);
    });

    it('refuses a running squad and deletes nothing', async () => {
        const squad = await makeSquad();
        await fill(squad);
        expect((await as('owner').del(`/api/squads/${squad._id}`)).status).toBe(409);
        expect(await row(squad)).not.toBeNull();
        expect(await Task.countDocuments({ squadId: squad._id })).toBe(1);
        expect(stream.deleteSquadChannel).not.toHaveBeenCalled();
    });

    it('is owner only and leaves everything when refused', async () => {
        const squad = await closed();
        await fill(squad);
        expect((await as('alice').del(`/api/squads/${squad._id}`)).status).toBe(403);
        expect((await as('stranger').del(`/api/squads/${squad._id}`)).status).toBe(404);
        expect(await row(squad)).not.toBeNull();
        expect(await Task.countDocuments({ squadId: squad._id })).toBe(1);
    });

    it('keeps the squad if the chat cannot be deleted, and a retry then works', async () => {
        const squad = await closed();
        await fill(squad);
        stream.deleteSquadChannel.mockRejectedValueOnce(new Error('stream down'));
        expect((await as('owner').del(`/api/squads/${squad._id}`)).status).toBe(502);
        expect(await row(squad)).not.toBeNull();
        expect(await Task.countDocuments({ squadId: squad._id })).toBe(1);
        expect((await as('owner').del(`/api/squads/${squad._id}`)).status).toBe(204);
    });

    it('treats an already-deleted chat as fine', async () => {
        const squad = await closed();
        stream.deleteSquadChannel.mockRejectedValueOnce(Object.assign(new Error('gone'), { status: 404 }));
        expect((await as('owner').del(`/api/squads/${squad._id}`)).status).toBe(204);
    });

    it("does not touch another squad's data", async () => {
        const squad = await closed();
        const other = await makeSquad();
        await fill(squad);
        await fill(other);
        await as('owner').del(`/api/squads/${squad._id}`);
        expect(await row(other)).not.toBeNull();
        expect(await Task.countDocuments({ squadId: other._id })).toBe(1);
        expect(await Membership.countDocuments({ squadId: other._id })).toBeGreaterThan(0);
    });
});
