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
    deleteStreamUser: vi.fn(),
    addUserToPublicChannels: vi.fn(),
}));

const { default: app } = await import('../src/app.js');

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
});
