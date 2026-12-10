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
    getSquadMessage: vi.fn(),
}));
vi.mock('../src/config/stream.js', () => stream);

const { default: app } = await import('../src/app.js');
const { Squad } = await import('../src/models/squad.model.js');
const { Membership } = await import('../src/models/membership.model.js');
const { Task, MAX_OPEN_TASKS_PER_SQUAD } = await import('../src/models/task.model.js');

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

const as = (user) => ({
    get: (url) => request(app).get(url).set('x-test-user', user),
    post: (url, body) => request(app).post(url).set('x-test-user', user).send(body),
    patch: (url, body) => request(app).patch(url).set('x-test-user', user).send(body),
    delete: (url) => request(app).delete(url).set('x-test-user', user),
});

// owner + alice (active) + bob (active)
const makeSquad = async () => {
    const res = await as('owner').post('/api/squads', {
        title: 'Hack team', goal: 'Ship it', deadline: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    });
    const squad = res.body.squad;
    for (const u of ['alice', 'bob']) {
        await as(u).post('/api/squads/join', { inviteCode: squad.inviteCode });
        await as('owner').post(`/api/squads/${squad._id}/members/${u}/approve`);
    }
    return squad;
};
const url = (squad, rest = '') => `/api/squads/${squad._id}/tasks${rest}`;

describe('creating and listing tasks', () => {
    it('lets any member create a task, and members see it', async () => {
        const squad = await makeSquad();
        const res = await as('alice').post(url(squad), { title: '  Write the API  ' });
        expect(res.status).toBe(201);
        expect(res.body.task).toMatchObject({ title: 'Write the API', status: 'todo', owner: null });
        const list = await as('bob').get(url(squad));
        expect(list.body.tasks).toHaveLength(1);
    });

    it('hides the board from non-members (404) and requires sign-in', async () => {
        const squad = await makeSquad();
        await as('alice').post(url(squad), { title: 'x' });
        expect((await as('stranger').get(url(squad))).status).toBe(404);
        expect((await as('stranger').post(url(squad), { title: 'y' })).status).toBe(404);
        expect((await request(app).get(url(squad))).status).toBe(401);
        expect(await Task.countDocuments()).toBe(1);
    });

    it('rejects bad titles: empty, too long, multi-line, and secrets', async () => {
        const squad = await makeSquad();
        expect((await as('alice').post(url(squad), { title: '   ' })).status).toBe(400);
        expect((await as('alice').post(url(squad), { title: 'a'.repeat(141) })).status).toBe(400);
        expect((await as('alice').post(url(squad), { title: 'line one\n## injected heading' })).status).toBe(400);
        const secret = await as('alice').post(url(squad), { title: 'use key sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' });
        expect(secret.status).toBe(422);
        expect(await Task.countDocuments()).toBe(0);
    });

    it('only lets the owner be an active member of THIS squad', async () => {
        const squad = await makeSquad();
        const other = (await as('zed').post('/api/squads', {
            title: 'Other', goal: 'g', deadline: new Date(Date.now() + 3600e3).toISOString(),
        })).body.squad;
        expect((await as('alice').post(url(squad), { title: 't', ownerId: 'zed' })).status).toBe(422);
        expect(other).toBeTruthy();
        const ok = await as('alice').post(url(squad), { title: 't', ownerId: 'bob' });
        expect(ok.status).toBe(201);
        expect(ok.body.task.owner.id).toBe('bob');
    });

    it('caps unfinished tasks per squad', async () => {
        const squad = await makeSquad();
        await Task.insertMany(
            Array.from({ length: MAX_OPEN_TASKS_PER_SQUAD }, (_, i) => ({ squadId: squad._id, title: `t${i}`, createdBy: 'alice' }))
        );
        expect((await as('alice').post(url(squad), { title: 'one too many' })).status).toBe(409);
    });
});

describe('updating tasks', () => {
    it('lets any member move, rename and assign a task, and tracks doneAt', async () => {
        const squad = await makeSquad();
        const id = (await as('alice').post(url(squad), { title: 'Build' })).body.task.id;

        const doing = await as('bob').patch(url(squad, `/${id}`), { status: 'doing', ownerId: 'bob' });
        expect(doing.status).toBe(200);
        expect(doing.body.task).toMatchObject({ status: 'doing', owner: { id: 'bob' } });

        const done = await as('owner').patch(url(squad, `/${id}`), { status: 'done', title: 'Build it' });
        expect(done.body.task.status).toBe('done');
        expect(done.body.task.doneAt).toBeTruthy();

        const reopened = await as('alice').patch(url(squad, `/${id}`), { status: 'todo', ownerId: null });
        expect(reopened.body.task).toMatchObject({ status: 'todo', owner: null, doneAt: null });
    });

    it('rejects an empty update, an invalid status, and a non-member owner', async () => {
        const squad = await makeSquad();
        const id = (await as('alice').post(url(squad), { title: 'Build' })).body.task.id;
        expect((await as('alice').patch(url(squad, `/${id}`), {})).status).toBe(400);
        expect((await as('alice').patch(url(squad, `/${id}`), { status: 'blocked' })).status).toBe(400);
        expect((await as('alice').patch(url(squad, `/${id}`), { ownerId: 'stranger' })).status).toBe(422);
    });

    it('cannot reach a task of another squad by id, even as a member of both', async () => {
        const a = await makeSquad();
        const b = (await as('alice').post('/api/squads', {
            title: 'Second', goal: 'g', deadline: new Date(Date.now() + 3600e3).toISOString(),
        })).body.squad;
        const taskInA = (await as('alice').post(url(a), { title: 'A only' })).body.task.id;
        expect((await as('alice').patch(url(b, `/${taskInA}`), { status: 'done' })).status).toBe(404);
        expect((await as('alice').delete(url(b, `/${taskInA}`))).status).toBe(404);
        expect((await Task.findById(taskInA)).status).toBe('todo');
    });

    it('cannot reopen a finished task past the unfinished-task cap', async () => {
        const squad = await makeSquad();
        const done = await Task.create({ squadId: squad._id, title: 'old', status: 'done', createdBy: 'alice', doneAt: new Date() });
        await Task.insertMany(
            Array.from({ length: MAX_OPEN_TASKS_PER_SQUAD }, (_, i) => ({ squadId: squad._id, title: `t${i}`, createdBy: 'alice' }))
        );
        expect((await as('alice').patch(url(squad, `/${done._id}`), { status: 'todo' })).status).toBe(409);
    });

    it('shows a task as unassigned once its owner has left the squad', async () => {
        const squad = await makeSquad();
        await as('alice').post(url(squad), { title: 'Bob does this', ownerId: 'bob' });
        await as('owner').delete(`/api/squads/${squad._id}/members/bob`);
        const list = await as('alice').get(url(squad));
        expect(list.body.tasks[0].owner).toBeNull();
    });
});

describe('deleting tasks', () => {
    it('allows the creator and the squad owner, but not other members', async () => {
        const squad = await makeSquad();
        const mine = (await as('alice').post(url(squad), { title: 'Alice made this' })).body.task.id;
        expect((await as('bob').delete(url(squad, `/${mine}`))).status).toBe(403);
        expect(await Task.countDocuments()).toBe(1);
        expect((await as('alice').delete(url(squad, `/${mine}`))).status).toBe(200);

        const another = (await as('alice').post(url(squad), { title: 'Owner removes it' })).body.task.id;
        const res = await as('owner').delete(url(squad, `/${another}`));
        expect(res.status).toBe(200);
        expect(res.body.tasks).toHaveLength(0);
    });
});

describe('closed squads', () => {
    it('are read-only for tasks but still readable', async () => {
        const squad = await makeSquad();
        const id = (await as('alice').post(url(squad), { title: 'Build' })).body.task.id;
        await Squad.updateOne({ _id: squad._id }, { status: 'closed' });

        expect((await as('alice').post(url(squad), { title: 'late' })).status).toBe(409);
        expect((await as('alice').patch(url(squad, `/${id}`), { status: 'done' })).status).toBe(409);
        expect((await as('owner').delete(url(squad, `/${id}`))).status).toBe(409);
        const list = await as('alice').get(url(squad));
        expect(list.status).toBe(200);
        expect(list.body.tasks).toHaveLength(1);
    });
});
