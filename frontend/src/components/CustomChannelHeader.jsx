import { ArrowLeftIcon, BookMarkedIcon, ListChecksIcon, PinIcon, SparklesIcon, UsersIcon, VideoIcon } from "lucide-react";
import { useChannelStateContext } from "stream-chat-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import PinnedMessagesModal from "./PinnedMessagesModal";
import SquadPanel from "./SquadPanel";
import ContextPanel from "./ContextPanel";
import SummaryPanel from "./SummaryPanel";
import TaskPanel from "./TaskPanel";
import { getSquad } from "../../lib/api";
import { formatCountdown } from "../../lib/time";

const CustomChannelHeader = () => {
    const { channel } = useChannelStateContext();
    const [, setSearchParams] = useSearchParams();

    // Squad channels carry the squad id (set by the backend when it creates them).
    const squadId = channel.data?.squadId;
    const { data: squad } = useQuery({
        queryKey: ["squad", squadId],
        queryFn: () => getSquad(squadId),
        enabled: !!squadId,
    });

    const [showSquad, setShowSquad] = useState(false);
    const [showContext, setShowContext] = useState(false);
    const [showSummary, setShowSummary] = useState(false);
    const [showTasks, setShowTasks] = useState(false);
    const [showPinnedMessages, setShowPinnedMessages] = useState(false);
    const [pinnedMessages, setPinnedMessages] = useState([]);

    const handleShowPinned = async () => {
        const channelState = await channel.query();
        setPinnedMessages(channelState.pinned_messages);
        setShowPinnedMessages(true);
    };

    const handleVideoCall = async () => {
        if (channel) {
            const callUrl = `${window.location.origin}/call/${channel.id}`;
            await channel.sendMessage({
                text: `I've started a video call. Join me here: ${callUrl}`,
            });
        }
    };

    return (
        <div className="chat-header">
            <div className="flex items-baseline gap-4 min-w-0">
                {/* only visible on small screens, where the squad list is a separate screen */}
                <button className="icon-btn chat-header__back" onClick={() => setSearchParams({})} aria-label="Back to squads">
                    <ArrowLeftIcon className="size-4" />
                </button>
                {/* title and countdown sit side by side on desktop and stacked on a phone */}
                <div className="chat-header__text">
                    <span className="chat-header__path truncate">{channel.data?.name ?? channel.id}</span>
                    {squad && <span className="chat-header__meta">{formatCountdown(squad.deadline)}</span>}
                </div>
            </div>

            <div className="flex items-center gap-1">
                {squadId && (
                    <button className="icon-btn" onClick={() => setShowSquad(true)} title="Squad details">
                        <UsersIcon className="size-4" />
                        <span>squad</span>
                    </button>
                )}

                {squadId && (
                    <button className="icon-btn" onClick={() => setShowContext(true)} title="Shared context">
                        <BookMarkedIcon className="size-4" />
                        <span>context</span>
                    </button>
                )}

                {squadId && (
                    <button className="icon-btn" onClick={() => setShowTasks(true)} title="Task board">
                        <ListChecksIcon className="size-4" />
                        <span>tasks</span>
                    </button>
                )}

                {squadId && (
                    <button className="icon-btn" onClick={() => setShowSummary(true)} title="AI summary of the context">
                        <SparklesIcon className="size-4" />
                        <span>summary</span>
                    </button>
                )}

                <button className="icon-btn" onClick={handleVideoCall} title="Start video call">
                    <VideoIcon className="size-4" />
                </button>

                <button className="icon-btn" onClick={handleShowPinned} title="Pinned messages">
                    <PinIcon className="size-4" />
                </button>
            </div>

            {showContext && <ContextPanel squadId={squadId} onClose={() => setShowContext(false)} />}
            {showTasks && <TaskPanel squadId={squadId} onClose={() => setShowTasks(false)} />}
            {showSummary && <SummaryPanel squadId={squadId} onClose={() => setShowSummary(false)} />}
            {showSquad && <SquadPanel squadId={squadId} onClose={() => setShowSquad(false)} />}

            {showPinnedMessages && (
                <PinnedMessagesModal
                    pinnedMessages={pinnedMessages}
                    onClose={() => setShowPinnedMessages(false)}
                />
            )}
        </div>
    );
};

export default CustomChannelHeader;
