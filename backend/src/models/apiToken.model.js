import crypto from 'crypto';
import mongoose from 'mongoose';

export const TOKEN_PREFIX = 'tgl_';
export const MAX_ACTIVE_TOKENS_PER_USER = 10;
export const DEFAULT_TOKEN_DAYS = 90;

// Tokens are 256 bits of randomness, so a fast SHA-256 hash is enough to protect
// them at rest (brute-forcing is impossible), and it lets us look a token up by
// its hash with an index. Passwords would need a slow hash like bcrypt; these don't.
export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const generateToken = () => TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url');

const apiTokenSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, index: true }, // Clerk id of the owner
        name: { type: String, required: true, trim: true, maxlength: 60 },
        // Only the hash is stored. The plain token is shown once at creation and never again.
        tokenHash: { type: String, required: true, unique: true },
        // First characters of the token, so a user can tell their tokens apart in a list.
        displayPrefix: { type: String, required: true },
        expiresAt: { type: Date, required: true },
        lastUsedAt: { type: Date },
        revokedAt: { type: Date },
    },
    { timestamps: true }
);

export const ApiToken = mongoose.model('ApiToken', apiTokenSchema);
