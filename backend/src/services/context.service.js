import { ContextEntry } from '../models/contextEntry.model.js';

// Shared by the REST controller and the MCP tools so both read context the same way.
// Superseded entries are excluded unless explicitly requested: the MCP tools and the
// markdown export never ask for them, so replaced decisions cannot mislead an AI tool.
export const findContextEntries = (squadId, { tag, since, limit = 100, includeSuperseded = false } = {}) => {
    const filter = { squadId, status: includeSuperseded ? { $in: ['active', 'superseded'] } : 'active' };
    if (tag) filter.tag = tag;
    if (since) filter.createdAt = { $gt: since };
    return ContextEntry.find(filter).sort({ createdAt: 1 }).limit(limit);
};
