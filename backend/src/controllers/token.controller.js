import {
    ApiToken,
    generateToken,
    hashToken,
    TOKEN_PREFIX,
    MAX_ACTIVE_TOKENS_PER_USER,
} from '../models/apiToken.model.js';

// Never expose the hash. The plain token only ever appears in the create response.
const toTokenJson = (t) => ({
    id: t._id,
    name: t.name,
    displayPrefix: t.displayPrefix,
    createdAt: t.createdAt,
    expiresAt: t.expiresAt,
    lastUsedAt: t.lastUsedAt ?? null,
});

const activeFilter = (userId) => ({ userId, revokedAt: null, expiresAt: { $gt: new Date() } });

export const createToken = async (req, res) => {
    const userId = req.auth().userId;

    const activeCount = await ApiToken.countDocuments(activeFilter(userId));
    if (activeCount >= MAX_ACTIVE_TOKENS_PER_USER) {
        return res.status(409).json({ error: `You can have at most ${MAX_ACTIVE_TOKENS_PER_USER} active tokens. Revoke one first.` });
    }

    const token = generateToken();
    const doc = await ApiToken.create({
        userId,
        name: req.body.name,
        tokenHash: hashToken(token),
        displayPrefix: token.slice(0, TOKEN_PREFIX.length + 4),
        expiresAt: new Date(Date.now() + req.body.expiresInDays * 24 * 60 * 60 * 1000),
    });

    // The only time the plain token is returned.
    res.status(201).json({ token, ...toTokenJson(doc) });
};

export const listTokens = async (req, res) => {
    const tokens = await ApiToken.find(activeFilter(req.auth().userId)).sort({ createdAt: -1 });
    res.json({ tokens: tokens.map(toTokenJson) });
};

export const revokeToken = async (req, res) => {
    // Filtering by userId is what stops someone revoking another user's token.
    const token = await ApiToken.findOneAndUpdate(
        { _id: req.params.id, userId: req.auth().userId, revokedAt: null },
        { revokedAt: new Date() }
    );
    if (!token) return res.status(404).json({ error: 'Token not found' });
    res.json({ id: token._id, revoked: true });
};
