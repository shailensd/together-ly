import axiosInstance from "./axios";

export async function getStreamToken() {
    const response = await axiosInstance.get("/chat/token");
    return response.data;
}

// ---- Squads ---------------------------------------------------------------
export async function createSquad(data) {
    const response = await axiosInstance.post("/squads", data);
    return response.data.squad;
}

export async function getSquad(squadId) {
    const response = await axiosInstance.get(`/squads/${squadId}`);
    return response.data.squad;
}

export async function getSquadMembers(squadId) {
    const response = await axiosInstance.get(`/squads/${squadId}/members`);
    return response.data.members;
}

// The invite code travels in the body (not the URL) because it is a secret.
export async function joinSquad(inviteCode) {
    const response = await axiosInstance.post("/squads/join", { inviteCode });
    return response.data;
}

export async function approveSquadMember(squadId, userId) {
    const response = await axiosInstance.post(`/squads/${squadId}/members/${userId}/approve`);
    return response.data;
}

// Owner only, and final: the squad becomes read-only (chat, context, summaries, tasks).
export async function closeSquad(squadId) {
    const response = await axiosInstance.post(`/squads/${squadId}/close`);
    return response.data.squad;
}

// Members only, running squads only. The server checks squad membership and registers the caller
// as a call member (only members can join). Options:
//   { ring: true, audioOnly } starts a NEW call and rings the other members -> { callType, callId, audioOnly }
//   { callId } joins that call; with no options it joins the squad's older permanent room.
export async function joinSquadCall(squadId, options = {}) {
    const response = await axiosInstance.post(`/squads/${squadId}/call`, options);
    return response.data;
}

// Owner only, closed squads only. Archiving hides the squad from everyone's list; it can be restored.
export async function archiveSquad(squadId) {
    const response = await axiosInstance.post(`/squads/${squadId}/archive`);
    return response.data.squad;
}

export async function unarchiveSquad(squadId) {
    const response = await axiosInstance.post(`/squads/${squadId}/unarchive`);
    return response.data.squad;
}

// Owner only, closed or archived squads only. Permanent: removes the squad, its chat and all its data.
export async function deleteSquad(squadId) {
    await axiosInstance.delete(`/squads/${squadId}`);
}

// Owner only. Moves the deadline later. A squad that closed because time ran out is reopened;
// one the owner closed by hand cannot be extended (the server says so).
export async function extendSquadDeadline(squadId, deadline) {
    const response = await axiosInstance.post(`/squads/${squadId}/extend`, { deadline });
    return response.data.squad;
}

// Used both for "owner removes / rejects" and for "member leaves" (userId = me).
export async function removeSquadMember(squadId, userId) {
    const response = await axiosInstance.delete(`/squads/${squadId}/members/${userId}`);
    return response.data;
}

// Turn an API error into a message a person can read.
export function getApiErrorMessage(error, fallback = "Something went wrong") {
    const data = error?.response?.data;
    if (data?.details?.length) return data.details.map((d) => d.message).join(", ");
    return data?.error || fallback;
}


// ---- Shared context -------------------------------------------------------
// Only the Stream message id and a tag are sent: the server reads the text and
// sender from Stream itself, so the browser cannot forge a quote.
export async function addContextEntry(squadId, { messageId, tag }) {
    const response = await axiosInstance.post(`/squads/${squadId}/context`, { messageId, tag });
    return response.data.entry;
}

// Replaced ("superseded") entries are only requested when the person asks to see them.
export async function getContextEntries(squadId, tag, includeSuperseded = false) {
    const params = {};
    if (tag) params.tag = tag;
    if (includeSuperseded) params.includeSuperseded = true;
    const response = await axiosInstance.get(`/squads/${squadId}/context`, { params });
    return response.data.entries;
}

export async function removeContextEntry(squadId, entryId) {
    const response = await axiosInstance.delete(`/squads/${squadId}/context/${entryId}`);
    return response.data;
}

// The export needs the auth header, so we fetch it as a file (blob) through axios
// instead of using a plain <a href> link, which could not send the token.
export async function exportContextMarkdown(squadId) {
    const response = await axiosInstance.get(`/squads/${squadId}/context/export.md`, {
        responseType: "blob",
    });
    return response.data;
}


// ---- Personal access tokens (for AI tools) --------------------------------
// The plain token is only in the create response; the list never contains it.
export async function createAccessToken({ name, expiresInDays }) {
    const response = await axiosInstance.post("/tokens", { name, expiresInDays });
    return response.data;
}

export async function getAccessTokens() {
    const response = await axiosInstance.get("/tokens");
    return response.data.tokens;
}

export async function revokeAccessToken(tokenId) {
    const response = await axiosInstance.delete(`/tokens/${tokenId}`);
    return response.data;
}

// Only the tag is editable. The text is a quote attributed to a teammate, so it can
// only change by re-reading the original chat message (refreshContextEntry).
export async function updateContextTag(squadId, entryId, tag) {
    const response = await axiosInstance.patch(`/squads/${squadId}/context/${entryId}`, { tag });
    return response.data.entry;
}

export async function supersedeContextEntry(squadId, entryId, supersededBy) {
    const response = await axiosInstance.post(`/squads/${squadId}/context/${entryId}/supersede`, { supersededBy });
    return response.data.entry;
}

export async function restoreContextEntry(squadId, entryId) {
    const response = await axiosInstance.post(`/squads/${squadId}/context/${entryId}/restore`);
    return response.data.entry;
}

// Resolves to { entry, changed }.
export async function refreshContextEntry(squadId, entryId) {
    const response = await axiosInstance.post(`/squads/${squadId}/context/${entryId}/refresh`);
    return response.data;
}

// ---- AI summary of the shared context ------------------------------------
// Resolves to { configured, dailyLimit, generationsToday, accepted, proposed }.
export async function getSummary(squadId) {
    const response = await axiosInstance.get(`/squads/${squadId}/summary`);
    return response.data;
}

// Can take up to about a minute (the model "thinks"), so there is deliberately no short timeout.
export async function generateSummary(squadId) {
    const response = await axiosInstance.post(`/squads/${squadId}/summary/generate`);
    return response.data.summary;
}

export async function acceptSummary(squadId, summaryId) {
    const response = await axiosInstance.post(`/squads/${squadId}/summary/${summaryId}/accept`);
    return response.data.summary;
}

export async function rejectSummary(squadId, summaryId) {
    const response = await axiosInstance.post(`/squads/${squadId}/summary/${summaryId}/reject`);
    return response.data.summary;
}

// ---- Task board ----------------------------------------------------------
// Every call resolves to the full, current list of tasks, so the screen never
// has to guess how one change affects the others.
export async function getTasks(squadId) {
    const response = await axiosInstance.get(`/squads/${squadId}/tasks`);
    return response.data.tasks;
}

export async function createTask(squadId, { title, ownerId }) {
    const response = await axiosInstance.post(`/squads/${squadId}/tasks`, { title, ownerId });
    return response.data.tasks;
}

// changes: any of { title, status, ownerId } (ownerId: null un-assigns).
export async function updateTask(squadId, taskId, changes) {
    const response = await axiosInstance.patch(`/squads/${squadId}/tasks/${taskId}`, changes);
    return response.data.tasks;
}

export async function deleteTask(squadId, taskId) {
    const response = await axiosInstance.delete(`/squads/${squadId}/tasks/${taskId}`);
    return response.data.tasks;
}
