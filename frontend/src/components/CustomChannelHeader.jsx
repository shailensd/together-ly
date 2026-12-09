import { BookMarkedIcon, PinIcon, UsersIcon, VideoIcon } from "lucide-react";
import { useChannelStateContext } from "stream-chat-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import PinnedMessagesModal from "./PinnedMessagesModal";
import SquadPanel from "./SquadPanel";
import ContextPanel from "./ContextPanel";
import { getSquad } from "../../lib/api";
import { formatTimeLeft } from "../../lib/time";

const CustomChannelHeader = () => {
    const { channel } = useChannelStateContext();

    // Squad channels carry the squad id (set by the backend when it creates them).
    const squadId = channel.data?.squadId;
    const { data: squad } = useQuery({
        queryKey: ["squad", squadId],
        queryFn: () => getSquad(squadId),
        enabled: !!squadId,
    });

    const [showSquad, setShowSquad] = useState(false);
    const [showContext, setShowContext] = useState(false);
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
        <div className="h-14 border-b border-gray-200 flex items-center px-4 justify-between bg-white">
            <div className="flex flex-col leading-tight">
                <span className="font-medium text-[#1D1C1D]">{channel.data?.name ?? channel.id}</span>
                {squad && <span className="text-xs text-[#616061]">{formatTimeLeft(squad.deadline)}</span>}
            </div>

            <div className="flex items-center gap-3">
                {squadId && (
                    <button
                        className="flex items-center gap-2 hover:bg-[#F8F8F8] py-1 px-2 rounded"
                        onClick={() => setShowSquad(true)}
                        title="Squad details"
                    >
                        <UsersIcon className="size-5 text-[#616061]" />
                        <span className="text-sm text-[#616061]">Squad</span>
                    </button>
                )}

                {squadId && (
                    <button
                        className="flex items-center gap-2 hover:bg-[#F8F8F8] py-1 px-2 rounded"
                        onClick={() => setShowContext(true)}
                        title="Shared context"
                    >
                        <BookMarkedIcon className="size-5 text-[#616061]" />
                        <span className="text-sm text-[#616061]">Context</span>
                    </button>
                )}

                <button className="hover:bg-[#F8F8F8] p-1 rounded" onClick={handleVideoCall} title="Start Video Call">
                    <VideoIcon className="size-5 text-[#1264A3]" />
                </button>

                <button className="hover:bg-[#F8F8F8] p-1 rounded" onClick={handleShowPinned}>
                    <PinIcon className="size-4 text-[#616061]" />
                </button>
            </div>

            {showContext && <ContextPanel squadId={squadId} onClose={() => setShowContext(false)} />}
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
