import express from 'express';
import { protectRoute } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { requireSquadMember, requireSquadOwner } from '../middlewares/squad.middleware.js';
import {
    createSquadBody,
    joinSquadBody,
    squadIdParams,
    squadMemberParams,
    extendDeadlineBody,
    joinCallBody,
} from '../validators/squad.validator.js';
import {
    addContextBody,
    contextEntryParams,
    listContextQuery,
    updateTagBody,
    supersedeBody,
} from '../validators/context.validator.js';
import {
    addContext,
    listContext,
    removeContext,
    exportContext,
    updateContextTag,
    supersedeContext,
    restoreContext,
    refreshContext,
} from '../controllers/context.controller.js';
import { summaryParams } from '../validators/summary.validator.js';
import { generateSummary, getSummary, acceptSummary, rejectSummary } from '../controllers/summary.controller.js';
import { taskParams, createTaskBody, updateTaskBody } from '../validators/task.validator.js';
import { listTasks, createTask, updateTask, deleteTask } from '../controllers/task.controller.js';
import {
    createSquad,
    listMySquads,
    getSquad,
    joinSquad,
    listMembers,
    approveMember,
    removeMember,
    closeSquad,
    extendSquadDeadline,
    archiveSquadNow,
    unarchiveSquad,
    deleteSquadNow,
    joinSquadCall,
} from '../controllers/squad.controller.js';

const router = express.Router();

// Every squad route requires a signed-in user.
router.use(protectRoute);

router.post('/', validate({ body: createSquadBody }), createSquad);
router.get('/', listMySquads);
router.post('/join', validate({ body: joinSquadBody }), joinSquad);

router.get('/:id', validate({ params: squadIdParams }), requireSquadMember, getSquad);
router.get('/:id/members', validate({ params: squadIdParams }), requireSquadMember, listMembers);
router.post('/:id/extend', validate({ params: squadIdParams, body: extendDeadlineBody }), requireSquadOwner, extendSquadDeadline);
router.post('/:id/call', validate({ params: squadIdParams, body: joinCallBody }), requireSquadMember, joinSquadCall);
router.post('/:id/archive', validate({ params: squadIdParams }), requireSquadOwner, archiveSquadNow);
router.post('/:id/unarchive', validate({ params: squadIdParams }), requireSquadOwner, unarchiveSquad);
router.delete('/:id', validate({ params: squadIdParams }), requireSquadOwner, deleteSquadNow);
router.post('/:id/close', validate({ params: squadIdParams }), requireSquadOwner, closeSquad);
router.post(
    '/:id/members/:userId/approve',
    validate({ params: squadMemberParams }),
    requireSquadOwner,
    approveMember
);
router.delete(
    '/:id/members/:userId',
    validate({ params: squadMemberParams }),
    requireSquadMember,
    removeMember
);

// ---- Shared context (any active member) ----
router.post('/:id/context', validate({ params: squadIdParams, body: addContextBody }), requireSquadMember, addContext);
router.get('/:id/context', validate({ params: squadIdParams, query: listContextQuery }), requireSquadMember, listContext);
router.get(
    '/:id/context/export.md',
    validate({ params: squadIdParams, query: listContextQuery }),
    requireSquadMember,
    exportContext
);
router.patch(
    '/:id/context/:entryId',
    validate({ params: contextEntryParams, body: updateTagBody }),
    requireSquadMember,
    updateContextTag
);
router.post(
    '/:id/context/:entryId/supersede',
    validate({ params: contextEntryParams, body: supersedeBody }),
    requireSquadMember,
    supersedeContext
);
router.post('/:id/context/:entryId/restore', validate({ params: contextEntryParams }), requireSquadMember, restoreContext);
router.post('/:id/context/:entryId/refresh', validate({ params: contextEntryParams }), requireSquadMember, refreshContext);
router.delete('/:id/context/:entryId', validate({ params: contextEntryParams }), requireSquadMember, removeContext);

// ---- AI summary of the shared context (any active member) ----
router.get('/:id/summary', validate({ params: squadIdParams }), requireSquadMember, getSummary);
router.post('/:id/summary/generate', validate({ params: squadIdParams }), requireSquadMember, generateSummary);
router.post('/:id/summary/:summaryId/accept', validate({ params: summaryParams }), requireSquadMember, acceptSummary);
router.post('/:id/summary/:summaryId/reject', validate({ params: summaryParams }), requireSquadMember, rejectSummary);

// ---- Task board (any active member) ----
router.get('/:id/tasks', validate({ params: squadIdParams }), requireSquadMember, listTasks);
router.post('/:id/tasks', validate({ params: squadIdParams, body: createTaskBody }), requireSquadMember, createTask);
router.patch('/:id/tasks/:taskId', validate({ params: taskParams, body: updateTaskBody }), requireSquadMember, updateTask);
router.delete('/:id/tasks/:taskId', validate({ params: taskParams }), requireSquadMember, deleteTask);

export default router;
