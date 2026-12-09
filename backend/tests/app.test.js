import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

// Avoid real Clerk/Stream/Sentry setup: tests only exercise routing and middleware behavior.
vi.mock('@clerk/express', () => ({
    clerkMiddleware: () => (req, res, next) => {
        req.auth = () => ({ userId: req.headers['x-test-user'] || null });
        next();
    },
}));
vi.mock('../src/config/stream.js', () => ({
    generateStreamToken: (id) => `token-for-${id}`,
    upsertStreamUser: vi.fn(),
    getSquadMessage: vi.fn(),
    deleteStreamUser: vi.fn(),
}));

const { default: app } = await import('../src/app.js');
const { ENV } = await import('../src/config/env.js');

describe('app', () => {
    it('serves the health route with security headers', async () => {
        const res = await request(app).get('/');
        expect(res.status).toBe(200);
        expect(res.headers['x-content-type-options']).toBe('nosniff');
    });

    it('no longer exposes the debug sentry route', async () => {
        const res = await request(app).get('/debug-sentry');
        expect(res.status).toBe(404);
    });

    it('rejects unauthenticated token requests', async () => {
        const res = await request(app).get('/api/chat/token');
        expect(res.status).toBe(401);
    });

    it('returns a stream token for an authenticated user', async () => {
        const res = await request(app).get('/api/chat/token').set('x-test-user', 'user_1');
        expect(res.status).toBe(200);
        expect(res.body.token).toBe('token-for-user_1');
    });

    it('does not let PATCH or DELETE reach the inngest handler', async () => {
        for (const method of ['patch', 'delete']) {
            const res = await request(app)[method]('/api/inngest');
            expect(res.status).toBe(404);
        }
    });

    it('enforces the API rate limit', async () => {
        // A separate app instance with a tiny limit, so the shared test config does not hide this.
        // Re-importing the app re-registers the Mongoose models, which Mongoose forbids, so clear them first.
        const mongoose = (await import('mongoose')).default;
        Object.keys(mongoose.models).forEach((name) => mongoose.deleteModel(name));
        vi.resetModules();
        process.env.API_RATE_LIMIT = '3';
        const { default: limitedApp } = await import('../src/app.js');
        process.env.API_RATE_LIMIT = String(ENV.API_RATE_LIMIT);
        const statuses = [];
        for (let i = 0; i < 5; i++) statuses.push((await request(limitedApp).get('/api/chat/token').set('x-test-user', 'u')).status);
        expect(statuses).toEqual([200, 200, 200, 429, 429]);

        // Behind the proxy, clients are told apart by the address the proxy reports, so one
        // client hitting its limit must not lock out another.
        const other = await request(limitedApp).get('/api/chat/token').set('x-test-user', 'u').set('X-Forwarded-For', '203.0.113.9');
        expect(other.status).toBe(200);
    });
});
