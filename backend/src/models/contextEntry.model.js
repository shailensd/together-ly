import mongoose from 'mongoose';

export const CONTEXT_TAGS = ['decision', 'spec', 'blocker', 'note'];
export const CONTEXT_STATUSES = ['active', 'superseded', 'removed'];
export const MAX_CONTEXT_TEXT = 4000;
export const MAX_ACTIVE_ENTRIES_PER_SQUAD = 500;

const contextEntrySchema = new mongoose.Schema(
    {
        squadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Squad', required: true },
        // Who wrote the original message (Clerk id), plus a name snapshot so the
        // entry still reads correctly if they later change or delete their account.
        senderId: { type: String, required: true },
        senderName: { type: String, required: true },
        // Copied from Stream at add time; later edits/deletes of the chat message
        // do not silently change what teammates' AI tools see.
        text: { type: String, required: true, maxlength: MAX_CONTEXT_TEXT },
        sourceMessageId: { type: String, required: true },
        sourceTimestamp: { type: Date, required: true },
        addedBy: { type: String, required: true },
        tag: { type: String, enum: CONTEXT_TAGS, default: 'note' },
        // Removal is "soft": the row stays so we keep an audit trail.
        status: { type: String, enum: CONTEXT_STATUSES, default: 'active' },
        supersededBy: { type: mongoose.Schema.Types.ObjectId, ref: 'ContextEntry' },
        // Set when the text was re-read from Stream after the original author edited the message.
        refreshedAt: { type: Date },
    },
    { timestamps: true }
);

// The main read: "active entries of this squad, in order".
contextEntrySchema.index({ squadId: 1, status: 1, createdAt: 1 });
contextEntrySchema.index({ squadId: 1, sourceMessageId: 1 });

export const ContextEntry = mongoose.model('ContextEntry', contextEntrySchema);
