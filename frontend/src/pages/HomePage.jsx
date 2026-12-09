import { UserButton } from "@clerk/clerk-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useStreamChat } from "../hooks/useStreamChat";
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

const HomePage = () => {
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
    const [contextMessage, setContextMessage] = useState(null);
    const [isTokensModalOpen, setIsTokensModalOpen] = useState(false);
    const [searchParams, setSearchParams] = useSearchParams();

    const { chatClient, error, isLoading } = useStreamChat();

    // derive the active channel from the URL params
    const channelId = searchParams.get("channel");
    const activeChannel = useMemo(
        () => (chatClient && channelId ? chatClient.channel("messaging", channelId) : null),
        [chatClient, channelId]
    );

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
            <Chat client={chatClient}>
                <div className="chat-container">
                    {/* LEFT SIDEBAR */}
                    <div className="str-chat__channel-list">
                        <div className="team-channel-list">
                            {/* HEADER */}
                            <div className="team-channel-list__header gap-4">
                                <div className="brand-container">
                                    <img src="/logo.png" alt="Logo" className="brand-logo" />
                                    <span className="brand-name">Togetherly</span>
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
                                        <span>Start a squad</span>
                                    </button>
                                    <button onClick={() => setIsJoinModalOpen(true)} className="create-channel-btn mt-2">
                                        <KeyRoundIcon className="size-4" />
                                        <span>Join with code</span>
                                    </button>
                                    <button onClick={() => setIsTokensModalOpen(true)} className="create-channel-btn mt-2">
                                        <PlugIcon className="size-4" />
                                        <span>Connect AI tools</span>
                                    </button>
                                </div>

                                {/* CHANNEL LIST */}
                                <ChannelList
                                    filters={{
                                        type: "messaging",
                                        members: { $in: [chatClient?.user?.id] },
                                        // only squad channels (created by our backend) are shown
                                        squadId: { $exists: true },
                                    }}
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
                                                    <span>Your squads</span>
                                                </div>
                                            </div>

                                            {/* todos: add better components here instead of just a simple text  */}
                                            {loading && <div className="loading-message">Loading squads...</div>}
                                            {error && <div className="error-message">Error loading squads</div>}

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
                                    <CustomChannelHeader />
                                    <MessageList customMessageActions={customMessageActions} />
                                    <MessageInput />
                                </Window>

                                <Thread />
                            </Channel>
                        ) : (
                            <div className="h-full flex items-center justify-center text-[#616061] text-center px-6">
                                Pick a squad on the left, start a new one, or join one with an invite code.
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
        </div>
    );
};
export default HomePage;