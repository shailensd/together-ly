import { ArrowLeftIcon, BookMarkedIcon, ListChecksIcon, PhoneIcon, SparklesIcon, UsersIcon, VideoIcon } from "lucide-react";
import { useChannelStateContext } from "stream-chat-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import SquadPanel from "./SquadPanel";
import ContextPanel from "./ContextPanel";
import SummaryPanel from "./SummaryPanel";
import TaskPanel from "./TaskPanel";
import toast from "react-hot-toast";
import { getApiErrorMessage, getSquad, joinSquadCall } from "../../lib/api";
import { squadClock } from "../../lib/time";

const CustomChannelHeader = ({ onCall }) => {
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
    // Starts a call: the server creates a new call room and rings the other members, the call opens
    // over the chat for us, and a link goes into the chat as a fallback for anyone who is not online
    // (the audio link has ?audio=1, which joins with the camera off).
    const startCall = async (audioOnly) => {
        if (!channel || !squadId) return;
        try {
            const room = await joinSquadCall(squadId, { ring: true, audioOnly });
            onCall({ squadId, callType: room.callType, callId: room.callId, audioOnly, outgoing: true });
            const callUrl = `${window.location.origin}/call/${room.callId}${audioOnly ? "?audio=1" : ""}`;
            await channel.sendMessage({
                text: `I've started ${audioOnly ? "an audio" : "a video"} call. Join me here: ${callUrl}`,
            });
        } catch (error) {
            toast.error(getApiErrorMessage(error, "Could not start the call"));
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
                    {squad && <span className="chat-header__meta">{squadClock(squad)}</span>}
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

                <button className="icon-btn" onClick={() => startCall(true)} title="Start audio call">
                    <PhoneIcon className="size-4" />
                </button>

                <button className="icon-btn" onClick={() => startCall(false)} title="Start video call">
                    <VideoIcon className="size-4" />
                </button>
            </div>

            {showContext && <ContextPanel squadId={squadId} onClose={() => setShowContext(false)} />}
            {showTasks && <TaskPanel squadId={squadId} onClose={() => setShowTasks(false)} />}
            {showSummary && <SummaryPanel squadId={squadId} onClose={() => setShowSummary(false)} />}
            {showSquad && <SquadPanel squadId={squadId} onClose={() => setShowSquad(false)} />}

        </div>
    );
};

export default CustomChannelHeader;
