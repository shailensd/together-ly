import { ContextEntry } from '../models/contextEntry.model.js';

// Shared by the REST controller and the MCP tools so both read context the same way.
export const findContextEntries = (squadId, { tag, since, limit = 100 } = {}) => {
    const filter = { squadId, status: 'active' };
    if (tag) filter.tag = tag;
    if (since) filter.createdAt = { $gt: since };
    return ContextEntry.find(filter).sort({ createdAt: 1 }).limit(limit);
};
