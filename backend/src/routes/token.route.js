import express from 'express';
import { protectRoute } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { createTokenBody, tokenIdParams } from '../validators/token.validator.js';
import { createToken, listTokens, revokeToken } from '../controllers/token.controller.js';

const router = express.Router();

// These routes accept only a Clerk browser session (protectRoute), never a personal
// access token. Otherwise a leaked token could be used to mint more tokens.
router.use(protectRoute);

router.post('/', validate({ body: createTokenBody }), createToken);
router.get('/', listTokens);
router.delete('/:id', validate({ params: tokenIdParams }), revokeToken);

export default router;
