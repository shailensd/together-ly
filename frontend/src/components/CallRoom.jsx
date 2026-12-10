import { useEffect } from "react";
import { CallControls, CallingState, SpeakerLayout, StreamTheme, useCallStateHooks } from "@stream-io/video-react-sdk";
import "@stream-io/video-react-sdk/dist/css/styles.css";

// The inside of a call: video grid and controls. Used by the full-page call (/call/:id, opened from
// an old chat link) and by the in-app call that opens over the chat.
const CallRoom = ({ onLeft, showRinging = false }) => {
    const { useCallCallingState, useParticipantCount } = useCallStateHooks();
    const callingState = useCallCallingState();
    const participantCount = useParticipantCount();

    useEffect(() => {
        if (callingState === CallingState.LEFT) onLeft();
    }, [callingState, onLeft]);

    return (
        <StreamTheme>
            {showRinging && participantCount <= 1 && (
                <div className="text-center text-accent text-xs mb-2 cursor">&gt; ringing your teammates</div>
            )}
            <SpeakerLayout />
            <CallControls />
        </StreamTheme>
    );
};

export default CallRoom;
