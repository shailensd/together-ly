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
