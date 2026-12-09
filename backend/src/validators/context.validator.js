import { z } from 'zod';
import { CONTEXT_TAGS } from '../models/contextEntry.model.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

// Note: no `text` or `senderName` here on purpose. The server reads those from Stream.
export const addContextBody = z.object({
    messageId: z.string().min(1).max(128),
    tag: z.enum(CONTEXT_TAGS).default('note'),
});

export const contextEntryParams = z.object({ id: objectId, entryId: objectId });

export const listContextQuery = z.object({
    tag: z.enum(CONTEXT_TAGS).optional(),
    since: z.coerce.date().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
    includeSuperseded: z.stringbool().default(false),
});

export const updateTagBody = z.object({ tag: z.enum(CONTEXT_TAGS) });

export const supersedeBody = z.object({ supersededBy: objectId });
