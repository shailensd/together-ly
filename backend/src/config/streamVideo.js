import { StreamClient } from '@stream-io/node-sdk';
import { ENV } from './env.js';
import { squadChannelId } from './stream.js';

// Squad calls use their own call type, "squad", whose permissions let only call MEMBERS join
// (see scripts/setup-call-type.mjs). Our server decides who becomes a member: it checks squad
// membership first. So the people who can join a squad's call are exactly the squad's members,
// not "anyone signed in who has the link".
export const SQUAD_CALL_TYPE = 'squad';

// Created on first use so that tests and tools that never place a call never need Stream keys.
let client;
const videoClient = () => (client ??= new StreamClient(ENV.STREAM_API_KEY, ENV.STREAM_API_SECRET));

const squadCall = (squadId) => videoClient().video.call(SQUAD_CALL_TYPE, squadChannelId(squadId));

// The role the "squad" call type grants join permission to. It must be set explicitly: a member
// added without a role is treated as an ordinary "user", which that call type gives nothing.
export const CALL_MEMBER_ROLE = 'call_member';

// Makes sure the squad's call exists and that this user may join it. Called only after the
// backend has verified the user is an active member of an open squad.
export const ensureSquadCall = async (squadId, userId) => {
    const call = squadCall(squadId);
    await call.getOrCreate({ data: { created_by_id: userId, members: [{ user_id: userId, role: CALL_MEMBER_ROLE }] } });
    // getOrCreate only sets members when it creates the call, so add this person explicitly. This also
    // corrects the role of anyone who was added earlier without one.
    await call.updateCallMembers({ update_members: [{ user_id: userId, role: CALL_MEMBER_ROLE }] });
    return { callType: SQUAD_CALL_TYPE, callId: squadChannelId(squadId) };
};

// Called when someone leaves or is removed, so an old call membership cannot outlive squad membership.
export const removeCallMember = async (squadId, userId) => {
    await squadCall(squadId).updateCallMembers({ remove_members: [userId] });
};

// One-time setup (npm run calls:setup): creates or updates the "squad" call type so that only
// call members can join. Starts from the default type's permissions so nothing else changes.
export const setupSquadCallType = async () => {
    const video = videoClient().video;
    const defaults = (await video.getCallType({ name: 'default' })).grants;
    const union = (...lists) => [...new Set(lists.flat().filter(Boolean))];
    const grants = {
        ...defaults,
        // Everything an ordinary signed-in user could do now needs call membership.
        call_member: union(defaults.call_member, defaults.user),
        user: [],
        guest: [],
        anonymous: [],
    };
    try {
        await video.updateCallType({ name: SQUAD_CALL_TYPE, grants });
        return 'updated';
    } catch (error) {
        await video.createCallType({ name: SQUAD_CALL_TYPE, grants });
        return 'created';
    }
};
