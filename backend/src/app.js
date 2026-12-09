import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { serve } from 'inngest/express';
import { clerkMiddleware } from '@clerk/express';
import * as Sentry from '@sentry/node';
import { ENV } from './config/env.js';
import { inngest, functions } from './config/inngest.js';
import chatRoutes from './routes/chat.route.js';
import squadRoutes from './routes/squad.route.js';

const app = express();

app.use(helmet());
app.use(express.json({ limit: '100kb' }));
app.use(cors({ origin: ENV.CLIENT_URL, credentials: true }));

// Inngest authenticates its own requests via signing key and must not be rate limited
// or parsed by Clerk, so it is mounted before those middlewares.
// Security: explicitly restrict Inngest serve to only the required HTTP methods.
// PATCH, OPTIONS, and DELETE must never reach the serve handler (CVE disclosed 2026-04).
const inngestHandler = serve({ client: inngest, functions });
app.get('/api/inngest', inngestHandler);
app.post('/api/inngest', inngestHandler);
app.put('/api/inngest', inngestHandler);

app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use(clerkMiddleware()); // req.auth will be set

app.get('/', (req, res) => {
    res.send('Togetherly backend is running');
});

app.use('/api/chat', chatRoutes);
app.use('/api/squads', squadRoutes);

Sentry.setupExpressErrorHandler(app);

export default app;
