import { useEffect, useState } from "react";
import { StreamCall } from "@stream-io/video-react-sdk";
import toast from "react-hot-toast";
import { getApiErrorMessage, joinSquadCall } from "../../lib/api";
import CallRoom from "./CallRoom";

// A call that opens over the chat, for the person who started it and for people who accepted the
// ring. Must be rendered inside <StreamVideo>. The server is asked first (it re-checks squad
// membership and registers us as a call member), then we join the room.
const CallOverlay = ({ client, squadId, callType, callId, audioOnly, outgoing, onClose }) => {
    const [call, setCall] = useState(null);

    useEffect(() => {
        // Each run owns its own join. If the effect runs again (React runs effects twice in
        // development) the cleanup leaves the first call, so nobody gets two seats in the room.
        let cancelled = false;
        let callInstance;

        (async () => {
            try {
                await joinSquadCall(squadId, { callId });
                if (cancelled) return;
                callInstance = client.call(callType, callId);
                if (audioOnly) await callInstance.camera.disable();
                await callInstance.join();
                if (cancelled) {
                    callInstance.leave().catch(() => {});
                    return;
                }
                setCall(callInstance);
            } catch (error) {
                if (cancelled) return;
                console.log("Error joining call:", error);
                toast.error(error?.response ? getApiErrorMessage(error) : "Cannot connect to the call.");
                onClose();
            }
        })();

        return () => {
            cancelled = true;
            setCall(null);
            callInstance?.leave().catch(() => {});
        };
    }, [client, squadId, callType, callId, audioOnly, onClose]);

    return (
        <div className="fixed inset-0 z-[60] bg-bg flex flex-col items-center justify-center">
            <div className="w-full max-w-4xl mx-auto">
                {call ? (
                    <StreamCall call={call}>
                        <CallRoom onLeft={onClose} showRinging={outgoing} />
                    </StreamCall>
                ) : (
                    <div className="text-center text-accent cursor">&gt; connecting to call</div>
                )}
            </div>
        </div>
    );
};

export default CallOverlay;
