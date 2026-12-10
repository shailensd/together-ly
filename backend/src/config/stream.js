import { StreamChat } from 'stream-chat';
import { ENV } from './env.js';

const streamClient = StreamChat.getInstance(ENV.STREAM_API_KEY, ENV.STREAM_API_SECRET);

export const upsertStreamUser = async (userData) => {
    try {
        await streamClient.upsertUser(userData);
        console.log('Stream user upserted/updated successfully:', userData.name);
    } catch (error) {
        console.error('Error upserting/updating Stream user:', error);
    }
}

export const deleteStreamUser = async (userId) => {
    try {
        await streamClient.deleteUser(userId);
        console.log('Stream user deleted successfully:', userId);
    } catch (error) {
        console.error('Error deleting Stream user:', error);
    }
}

export const generateStreamToken = (userId) => {
    try {
        const userIdString = userId.toString();
        return streamClient.createToken(userIdString);
    } catch (error) {
        console.error('Error generating Stream token:', error);
        return null;
    }
}


// ---- Squad channels -------------------------------------------------------
// The backend owns squad channels: only the server (which holds the Stream
// secret) creates them and adds/removes members, so our database membership
// is the single source of truth for who can read a squad's chat.

import { squadChannelId } from '../utils/squadIds.js';
export { squadChannelId };

export const createSquadChannel = async ({ squadId, name, ownerId }) => {
    const channelId = squadChannelId(squadId);
    const channel = streamClient.channel('messaging', channelId, {
        name,
        created_by_id: ownerId,
        members: [ownerId],
        squadId: squadId.toString(),
    });
    await channel.create();
    return channelId;
};

export const addSquadChannelMember = async (squadId, userId) => {
    await streamClient.channel('messaging', squadChannelId(squadId)).addMembers([userId]);
};

export const removeSquadChannelMember = async (squadId, userId) => {
    await streamClient.channel('messaging', squadChannelId(squadId)).removeMembers([userId]);
};

// A frozen channel accepts no new messages or reactions; history stays readable.
// Used when a squad closes, so the chat is read-only like the rest of the squad.
export const freezeSquadChannel = async (squadId) => {
    await streamClient.channel('messaging', squadChannelId(squadId)).updatePartial({ set: { frozen: true } });
};

// The identity system notices are sent as. Stream's server-side API refuses a message
// with no author, so notices come from this bot user (never added to any squad as a member).
const BOT_USER = { id: 'togetherly-bot', name: 'Togetherly' };
let botReady = false;

// Lets people write in the chat again (used when an extended deadline reopens a squad).
export const unfreezeSquadChannel = async (squadId) => {
    await streamClient.channel('messaging', squadChannelId(squadId)).updatePartial({ set: { frozen: false } });
};

// Hides (or shows again) a squad's chat in members' sidebars. The client list filters on this flag.
export const setSquadChannelArchived = async (squadId, archived) => {
    await streamClient.channel('messaging', squadChannelId(squadId)).updatePartial({ set: { squadArchived: archived } });
};

// Posts a system notice (not a message from a person) in the squad's chat.
export const sendSquadSystemMessage = async (squadId, text) => {
    if (!botReady) {
        await streamClient.upsertUser(BOT_USER);
        botReady = true;
    }
    await streamClient
        .channel('messaging', squadChannelId(squadId))
        .sendMessage({ text, type: 'system', user_id: BOT_USER.id });
};

export const deleteSquadChannel = async (squadId) => {
    await streamClient.channel('messaging', squadChannelId(squadId)).delete();
};

// Fetches a message from Stream and returns it ONLY if it belongs to this
// squad's channel. Context entries are built from Stream's record of the
// message, never from text the browser sends, so nobody can forge a quote.
// Returns null when the message does not exist or is in another channel.
export const getSquadMessage = async (squadId, messageId) => {
    try {
        const { message } = await streamClient.getMessage(messageId);
        if (message.cid !== `messaging:${squadChannelId(squadId)}`) return null;
        return message;
    } catch (error) {
        if (error?.status === 404 || error?.code === 4) return null;
        throw error;
    }
};
