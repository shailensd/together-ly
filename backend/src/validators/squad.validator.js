import { z } from 'zod';

// Mongo ObjectIds are 24 hex characters. Checking the shape up front means a
// malformed id gets a clean 400 instead of a Mongoose CastError (500).
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

// Clerk user ids look like "user_2abc..."; we only require a sane bounded string.
const userId = z.string().min(1).max(128);

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// A deadline must be in the future and within a year from now (for creating AND extending).
const deadlineField = z.coerce
    .date()
    .refine((d) => d.getTime() > Date.now(), 'Deadline must be in the future')
    .refine((d) => d.getTime() < Date.now() + ONE_YEAR_MS, 'Deadline must be within a year');

// Starting a call (ring: true, optionally audio only) or joining one that exists (callId).
// The body may be missing entirely (a plain "join" with no options), so it defaults to {}.
export const joinCallBody = z
    .object({
        ring: z.boolean().optional(),
        audioOnly: z.boolean().optional(),
        callId: z.string().max(80).optional(),
    })
    .default({});

export const extendDeadlineBody = z.object({ deadline: deadlineField });

export const createSquadBody = z.object({
    title: z.string().trim().min(1).max(80),
    goal: z.string().trim().min(1).max(500),
    deadline: deadlineField,
    maxMembers: z.number().int().min(2).max(6).default(6),
    rolesNeeded: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    visibility: z.enum(['invite_only', 'discoverable']).default('invite_only'),
});

export const joinSquadBody = z.object({
    inviteCode: z.string().length(32).regex(/^[a-f\d]+$/i),
});

export const squadIdParams = z.object({ id: objectId });

export const squadMemberParams = z.object({ id: objectId, userId });
