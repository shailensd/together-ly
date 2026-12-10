import { z } from 'zod';
import { TASK_STATUSES, MAX_TASK_TITLE } from '../models/task.model.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

// One line, no control characters: the title is shown to teammates and read by AI tools,
// so it must not be able to fake markdown structure with line breaks.
const title = z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(MAX_TASK_TITLE)
    .refine((v) => !/[\u0000-\u001f\u007f]/.test(v), 'Title must be a single line of plain text');

const clerkId = z.string().min(1).max(128);

export const taskParams = z.object({ id: objectId, taskId: objectId });

export const createTaskBody = z.object({ title, ownerId: clerkId.optional() });

// Every field is optional, but at least one must be sent. ownerId: null un-assigns.
export const updateTaskBody = z
    .object({ title: title.optional(), status: z.enum(TASK_STATUSES).optional(), ownerId: clerkId.nullable().optional() })
    .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
