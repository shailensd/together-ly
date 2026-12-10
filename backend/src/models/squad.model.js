import crypto from 'crypto';
import mongoose from 'mongoose';

export const SQUAD_STATUSES = ['open', 'active', 'closed', 'archived'];
export const SQUAD_VISIBILITIES = ['invite_only', 'discoverable'];

const squadSchema = new mongoose.Schema(
    {
        // Clerk user id of the creator (same id Stream uses)
        ownerId: { type: String, required: true, index: true },
        title: { type: String, required: true, trim: true, maxlength: 80 },
        goal: { type: String, required: true, trim: true, maxlength: 500 },
        deadline: { type: Date, required: true },
        maxMembers: { type: Number, required: true, min: 2, max: 6, default: 6 },
        rolesNeeded: { type: [String], default: [] },
        status: { type: String, enum: SQUAD_STATUSES, default: 'open' },
        visibility: { type: String, enum: SQUAD_VISIBILITIES, default: 'invite_only' },
        // Secret used to request to join. Unguessable: 128 bits of randomness.
        inviteCode: {
            type: String,
            unique: true,
            default: () => crypto.randomBytes(16).toString('hex'),
        },
        streamChannelId: { type: String },
        // When it was closed, by the owner or because the deadline passed.
        closedAt: { type: Date },
        // Why it closed. A squad that closed because its deadline passed can be reopened by
        // extending the deadline; one the owner closed by hand cannot. Squads closed before this
        // field existed have none, and are treated as closed by the owner (the safe choice).
        closedReason: { type: String, enum: ['owner', 'deadline'] },
        // Set when the deadline reminder has been posted in the chat, so it is sent only once.
        reminderSentAt: { type: Date },
    },
    { timestamps: true }
);

export const Squad = mongoose.model('Squad', squadSchema);
