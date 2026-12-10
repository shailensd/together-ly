import mongoose from 'mongoose';

export const SUMMARY_SECTIONS = ['decisions', 'requirements', 'apiContracts', 'openQuestions', 'conflicts'];
// generating -> proposed -> accepted | rejected | replaced (by a newer one); or generating -> failed
export const SUMMARY_STATUSES = ['generating', 'failed', 'proposed', 'accepted', 'rejected', 'replaced'];

// One line of a summary. `entryIds` are the context entries it was drawn from: the proof
// that it came from the team's own words and not from the model's imagination.
const itemSchema = new mongoose.Schema(
    {
        text: { type: String, required: true, maxlength: 500 },
        entryIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ContextEntry' }],
    },
    { _id: false }
);

const sections = Object.fromEntries(SUMMARY_SECTIONS.map((key) => [key, { type: [itemSchema], default: [] }]));

const contextSummarySchema = new mongoose.Schema(
    {
        squadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Squad', required: true },
        status: { type: String, enum: SUMMARY_STATUSES, required: true },
        requestedBy: { type: String, required: true },
        model: { type: String },
        sections,
        // Hash of the entries this was built from; if it differs from the squad's current
        // entries, the summary is out of date.
        fingerprint: { type: String },
        entryCount: { type: Number, default: 0 },
        truncated: { type: Boolean, default: false },
        usage: { promptTokens: Number, completionTokens: Number },
        // Only a short error code is stored, never provider text or prompt content.
        errorCode: { type: String },
        decidedBy: { type: String },
        decidedAt: { type: Date },
    },
    { timestamps: true }
);

contextSummarySchema.index({ squadId: 1, createdAt: -1 });
// At most one generation in flight per squad: a double click (or two teammates at once)
// cannot start two paid LLM calls. The database enforces it, not application code.
contextSummarySchema.index(
    { squadId: 1 },
    { unique: true, partialFilterExpression: { status: 'generating' } }
);

export const ContextSummary = mongoose.model('ContextSummary', contextSummarySchema);
