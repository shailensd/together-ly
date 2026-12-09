import express from 'express';
import { protectRoute } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { requireSquadMember, requireSquadOwner } from '../middlewares/squad.middleware.js';
import {
    createSquadBody,
    joinSquadBody,
    squadIdParams,
    squadMemberParams,
} from '../validators/squad.validator.js';
import { addContextBody, contextEntryParams, listContextQuery } from '../validators/context.validator.js';
import { addContext, listContext, removeContext, exportContext } from '../controllers/context.controller.js';
import {
    createSquad,
    listMySquads,
    getSquad,
    joinSquad,
    listMembers,
    approveMember,
    removeMember,
} from '../controllers/squad.controller.js';

const router = express.Router();

// Every squad route requires a signed-in user.
router.use(protectRoute);

router.post('/', validate({ body: createSquadBody }), createSquad);
router.get('/', listMySquads);
router.post('/join', validate({ body: joinSquadBody }), joinSquad);

router.get('/:id', validate({ params: squadIdParams }), requireSquadMember, getSquad);
router.get('/:id/members', validate({ params: squadIdParams }), requireSquadMember, listMembers);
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
router.delete('/:id/context/:entryId', validate({ params: contextEntryParams }), requireSquadMember, removeContext);

export default router;
