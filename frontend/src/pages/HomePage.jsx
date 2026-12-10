import { UserButton } from "@clerk/clerk-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { StreamVideo } from "@stream-io/video-react-sdk";
import { useStreamChat } from "../hooks/useStreamChat";
import { useVideoClient } from "../hooks/useVideoClient";
import CallOverlay from "../components/CallOverlay";
import IncomingCalls from "../components/IncomingCalls";
import PageLoader from "../components/PageLoader";

import {
    Chat,
    Channel,
    ChannelList,
    MessageList,
    MessageInput,
    Thread,
    Window,
} from "stream-chat-react";

import "../styles/stream-chat-theme.css";
import { KeyRoundIcon, PlugIcon, PlusIcon, UsersIcon } from "lucide-react";
import CreateSquadModal from "../components/CreateSquadModal";
import JoinSquadModal from "../components/JoinSquadModal";
import AddToContextModal from "../components/AddToContextModal";
import AccessTokensModal from "../components/AccessTokensModal";
import CustomChannelPreview from "../components/CustomChannelPreview";
import CustomChannelHeader from "../components/CustomChannelHeader";
import ContextAwareMessage from "../components/ContextAwareMessage";

const HomePage = () => {
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
    const [contextMessage, setContextMessage] = useState(null);
    const [isTokensModalOpen, setIsTokensModalOpen] = useState(false);
    // Archived squads are hidden from the list unless asked for.
    const [showArchived, setShowArchived] = useState(false);
    const [searchParams, setSearchParams] = useSearchParams();

    const { chatClient, error, isLoading } = useStreamChat();
    // Connected for the whole session so incoming calls can ring. activeCall is the call open over the chat.
    const videoClient = useVideoClient();
    const [activeCall, setActiveCall] = useState(null);
    const closeCall = useCallback(() => setActiveCall(null), []);

    // derive the active channel from the URL params
    const channelId = searchParams.get("channel");
    const activeChannel = useMemo(
        () => (chatClient && channelId ? chatClient.channel("messaging", channelId) : null),
        [chatClient, channelId]
    );

    // If the squad open in this tab is deleted (by its owner, possibly from another device), leave it.
    // Stream's chat view crashes the whole page when its channel disappears underneath it.
    useEffect(() => {
        if (!chatClient || !channelId) return;
        const handler = (event) => {
            if (event.channel_id === channelId) setSearchParams({});
        };
        const subscription = chatClient.on("channel.deleted", handler);
        return () => subscription.unsubscribe();
    }, [chatClient, channelId, setSearchParams]);

    // Adds an "Add to context" item to every message's action menu.
    const customMessageActions = useMemo(
        () => ({ "Add to context": (message) => setContextMessage(message) }),
        []
    );

    // todo: handle this with a better component
    if (error) return <p>Something went wrong...</p>;
    if (isLoading || !chatClient) return <PageLoader />;

    return (
        <div className="chat-wrapper">
            <Chat client={chatClient} theme="str-chat__theme-dark">
                {/* "has-channel" lets small screens show either the list or the chat, not both */}
                <div className={`chat-container ${channelId ? "has-channel" : ""}`}>
                    {/* LEFT SIDEBAR */}
                    <div className="str-chat__channel-list">
                        <div className="team-channel-list">
                            {/* HEADER */}
                            <div className="team-channel-list__header gap-4">
                                <div className="brand-container">
                                    <img src="/logo.svg" alt="Logo" className="brand-logo" />
                                    <span className="brand-name cursor">togetherly</span>
                                </div>
                                <div className="user-button-wrapper">
                                    <UserButton />
                                </div>
                            </div>
                            {/* CHANNELS LIST */}
                            <div className="team-channel-list__content">
                                <div className="create-channel-section">
                                    <button onClick={() => setIsCreateModalOpen(true)} className="create-channel-btn">
                                        <PlusIcon className="size-4" />
                                        <span>start a squad</span>
                                    </button>
                                    <button onClick={() => setIsJoinModalOpen(true)} className="create-channel-btn mt-2">
                                        <KeyRoundIcon className="size-4" />
                                        <span>join with code</span>
                                    </button>
                                    <button onClick={() => setIsTokensModalOpen(true)} className="create-channel-btn mt-2">
                                        <PlugIcon className="size-4" />
                                        <span>connect ai tools</span>
                                    </button>
                                </div>

                                {/* CHANNEL LIST */}
                                <ChannelList
                                    key={showArchived ? "archived" : "active"}
                                    filters={{
                                        type: "messaging",
                                        members: { $in: [chatClient?.user?.id] },
                                        // only squad channels (created by our backend) are shown
                                        squadId: { $exists: true },
                                    }}
                                    // Stream cannot filter on "flag missing" for custom fields, so hide or show
                                    // archived squads here. Channels created before archiving existed have no flag.
                                    channelRenderFilterFn={(channels) =>
                                        channels.filter((c) => Boolean(c.data?.squadArchived) === showArchived)
                                    }
                                    options={{ state: true, watch: true }}
                                    Preview={({ channel }) => (
                                        <CustomChannelPreview
                                            channel={channel}
                                            activeChannel={activeChannel}
                                            setActiveChannel={(channel) => setSearchParams({ channel: channel.id })}
                                        />
                                    )}
                                    List={({ children, loading, error }) => (
                                        <div className="channel-sections">
                                            <div className="section-header">
                                                <div className="section-title">
                                                    <UsersIcon className="size-4" />
                                                    <span>{showArchived ? "archived squads" : "your squads"}</span>
                                                </div>
                                                <button className="link-action" onClick={() => setShowArchived((v) => !v)}>
                                                    {showArchived ? "back to squads" : "archived"}
                                                </button>
                                            </div>

                                            {/* todos: add better components here instead of just a simple text  */}
                                            {loading && <div className="loading-message">loading squads...</div>}
                                            {error && <div className="error-message">error loading squads</div>}

                                            <div className="channels-list">{children}</div>

                                        </div>
                                    )}
                                />
                            </div>
                        </div>
                    </div>

                    {/* RIGHT CONTAINER */}
                    <div className="chat-main">
                        {activeChannel ? (
                            <Channel channel={activeChannel}>
                                <Window>
                                    <CustomChannelHeader onCall={setActiveCall} />
                                    <MessageList
                                        Message={ContextAwareMessage}
                                        customMessageActions={customMessageActions}
                                        // no "pin": adding a message to the squad context covers that need
                                        messageActions={["delete", "edit", "flag", "markUnread", "mute", "quote", "react", "reply"]}
                                    />
                                    <MessageInput />
                                </Window>

                                <Thread />
                            </Channel>
                        ) : (
                            <div className="empty-state">
                                <div className="text-accent cursor">no squad selected</div>
                                <div>
                                    pick a squad on the left, <strong>start</strong> a new one, or{" "}
                                    <strong>join</strong> one with an invite code.
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {isCreateModalOpen && <CreateSquadModal onClose={() => setIsCreateModalOpen(false)} />}
                {contextMessage && (
                    <AddToContextModal
                        squadId={activeChannel?.data?.squadId}
                        message={contextMessage}
                        onClose={() => setContextMessage(null)}
                    />
                )}
                {isTokensModalOpen && <AccessTokensModal onClose={() => setIsTokensModalOpen(false)} />}
                {isJoinModalOpen && <JoinSquadModal onClose={() => setIsJoinModalOpen(false)} />}
            </Chat>

            {/* Calls: the ring card for incoming calls, and the call itself over the chat. */}
            {videoClient && (
                <StreamVideo client={videoClient}>
                    <IncomingCalls onAccept={setActiveCall} hidden={Boolean(activeCall)} />
                    {activeCall && (
                        <CallOverlay
                            key={activeCall.callId}
                            client={videoClient}
                            squadId={activeCall.squadId}
                            callType={activeCall.callType}
                            callId={activeCall.callId}
                            audioOnly={activeCall.audioOnly}
                            outgoing={activeCall.outgoing}
                            onClose={closeCall}
                        />
                    )}
                </StreamVideo>
            )}
        </div>
    );
};
export default HomePage;