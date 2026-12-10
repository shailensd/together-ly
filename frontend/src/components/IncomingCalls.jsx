import { useEffect } from "react";
import {
    CallingState,
    StreamCall,
    useCalls,
    useCall,
    useCallStateHooks,
} from "@stream-io/video-react-sdk";
import { PhoneIcon, PhoneOffIcon } from "lucide-react";

// Shows an accept / decline card for every call that is ringing this user. Must be rendered inside
// <StreamVideo>. Accepting hands the call to the app (which opens it over the chat); declining
// tells Stream, so the caller sees the rejection.
const IncomingCalls = ({ onAccept, hidden }) => {
    const calls = useCalls();
    if (hidden) return null;
    return (
        <div className="fixed top-4 right-4 z-[70] flex flex-col gap-2">
            {calls
                .filter((call) => !call.isCreatedByMe)
                .map((call) => (
                    <StreamCall key={call.cid} call={call}>
                        <IncomingCallCard onAccept={onAccept} />
                    </StreamCall>
                ))}
        </div>
    );
};

const IncomingCallCard = ({ onAccept }) => {
    const call = useCall();
    const { useCallCallingState, useCallCreatedBy, useCallCustomData } = useCallStateHooks();
    const callingState = useCallCallingState();
    const caller = useCallCreatedBy();
    const custom = useCallCustomData();
    const ringing = callingState === CallingState.RINGING;

    // Make the ring visible even when the tab is in the background.
    useEffect(() => {
        if (!ringing) return;
        const original = document.title;
        document.title = "incoming call - togetherly";
        return () => {
            document.title = original;
        };
    }, [ringing]);

    if (!ringing || !call) return null;

    const audioOnly = Boolean(custom?.audioOnly);
    return (
        <div className="border border-accent bg-bg p-4 w-72 shadow-lg" role="alertdialog" aria-label="Incoming call">
            <div className="text-[11px] uppercase tracking-widest text-muted mb-1">
                incoming {audioOnly ? "audio" : "video"} call
            </div>
            <div className="text-fg mb-3">{caller?.name ?? "A teammate"} is calling</div>
            <div className="flex gap-3">
                <button
                    className="btn btn-primary btn-small flex items-center gap-1"
                    onClick={() => onAccept({ squadId: custom?.squadId, callType: call.type, callId: call.id, audioOnly })}
                >
                    <PhoneIcon className="size-4" /> accept
                </button>
                <button
                    className="btn btn-secondary btn-small flex items-center gap-1"
                    onClick={() => call.leave({ reject: true }).catch(() => {})}
                >
                    <PhoneOffIcon className="size-4" /> decline
                </button>
            </div>
        </div>
    );
};

export default IncomingCalls;
