import { z } from 'zod';

export const createTokenBody = z.object({
    name: z.string().trim().min(1).max(60),
    expiresInDays: z.number().int().min(1).max(365).default(90),
});

export const tokenIdParams = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id') });
