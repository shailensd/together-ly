import { ApiToken, hashToken, TOKEN_PREFIX } from '../models/apiToken.model.js';

const LAST_USED_WRITE_INTERVAL_MS = 60 * 1000;

const unauthorized = (res, message) =>
    res
        .status(401)
        .set('WWW-Authenticate', 'Bearer realm="togetherly-mcp"')
        .json({ error: message });

// Authenticates a request that carries "Authorization: Bearer tgl_...".
// Sets req.tokenUserId (the Clerk id of the token's owner). Every failure returns
// the same generic 401, so an attacker cannot learn whether a token once existed,
// expired, or was revoked.
export const requireApiToken = async (req, res, next) => {
    try {
        const header = req.headers.authorization ?? '';
        const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
        if (!token.startsWith(TOKEN_PREFIX) || token.length > 200) {
            return unauthorized(res, 'Invalid or missing access token');
        }

        const record = await ApiToken.findOne({
            tokenHash: hashToken(token),
            revokedAt: null,
            expiresAt: { $gt: new Date() },
        });
        if (!record) return unauthorized(res, 'Invalid or missing access token');

        // "Last used" is shown to users so they can spot unused or suspicious tokens.
        // Write it at most once a minute so a busy agent does not cause a write per request.
        if (!record.lastUsedAt || Date.now() - record.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS) {
            await ApiToken.updateOne({ _id: record._id }, { lastUsedAt: new Date() });
        }

        req.tokenUserId = record.userId;
        next();
    } catch (error) {
        next(error);
    }
};
