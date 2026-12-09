import mongoose from 'mongoose';

export const MEMBERSHIP_ROLES = ['owner', 'member'];
export const MEMBERSHIP_STATUSES = ['requested', 'active', 'removed'];

const membershipSchema = new mongoose.Schema(
    {
        squadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Squad', required: true },
        // Clerk user id
        userId: { type: String, required: true },
        role: { type: String, enum: MEMBERSHIP_ROLES, default: 'member' },
        status: { type: String, enum: MEMBERSHIP_STATUSES, default: 'requested' },
        joinedAt: { type: Date },
    },
    { timestamps: true }
);

// A user has at most one membership record per squad. This is enforced by the
// database, so even two simultaneous join requests cannot create duplicates.
membershipSchema.index({ squadId: 1, userId: 1 }, { unique: true });
// "Which squads am I in?" is the most common query.
membershipSchema.index({ userId: 1, status: 1 });

export const Membership = mongoose.model('Membership', membershipSchema);
