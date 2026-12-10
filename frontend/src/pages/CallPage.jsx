import { useEffect, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@clerk/clerk-react";
import toast from "react-hot-toast";

import { getApiErrorMessage, getStreamToken, joinSquadCall } from "../../lib/api";

import {
    StreamVideo,
    StreamVideoClient,
    StreamCall,
    CallControls,
    SpeakerLayout,
    StreamTheme,
    CallingState,
    useCallStateHooks,
} from "@stream-io/video-react-sdk";

import "@stream-io/video-react-sdk/dist/css/styles.css";

const STREAM_API_KEY = import.meta.env.VITE_STREAM_API_KEY;

const CallPage = () => {
    const { id: callId } = useParams();
    // ?audio=1 joins with the camera off (an audio call). It can be switched on inside the call.
    const [searchParams] = useSearchParams();
    const audioOnly = searchParams.get("audio") === "1";
    const { user, isLoaded } = useUser();

    const [client, setClient] = useState(null);
    const [call, setCall] = useState(null);
    const [isConnecting, setIsConnecting] = useState(true);

    const { data: tokenData } = useQuery({
        queryKey: ["streamToken"],
        queryFn: getStreamToken,
        enabled: !!user,
    });

    useEffect(() => {
        const initCall = async () => {
            // tokenData is undefined until the token request finishes; this effect runs before that.
            if (!tokenData?.token || !user || !callId) return;

            try {
                const videoClient = new StreamVideoClient({
                    apiKey: STREAM_API_KEY,
                    user: {
                        id: user.id,
                        name: user.fullName,
                        image: user.imageUrl,
                    },
                    token: tokenData.token,
                });

                // The call id is the squad's chat channel id ("squad-<squad id>"). The server checks that
                // we are a member and makes us a member of the call room, which only members may join.
                const squadId = callId.replace(/^squad-/, "");
                const room = await joinSquadCall(squadId);
                const callInstance = videoClient.call(room.callType, room.callId);
                if (audioOnly) await callInstance.camera.disable();
                await callInstance.join();

                setClient(videoClient);
                setCall(callInstance);
            } catch (error) {
                console.log("Error init call:", error);
                toast.error(error?.response ? getApiErrorMessage(error) : "Cannot connect to the call.");
            } finally {
                setIsConnecting(false);
            }
        };

        initCall();
    }, [tokenData, user, callId, audioOnly]);

    if (isConnecting || !isLoaded) {
        return <div className="h-screen flex justify-center items-center bg-bg text-accent cursor">&gt; connecting to call</div>;
    }

    return (
        <div className="h-screen flex flex-col items-center justify-center bg-bg">
            <div className="relative w-full max-w-4xl mx-auto">
                {client && call ? (
                    <StreamVideo client={client}>
                        <StreamCall call={call}>
                            <CallContent />
                        </StreamCall>
                    </StreamVideo>
                ) : (
                    <div className="flex items-center justify-center h-full">
                        <p className="text-danger">! could not initialize call. refresh or try again later</p>
                    </div>
                )}
            </div>
        </div>
    );
};

const CallContent = () => {
    const { useCallCallingState } = useCallStateHooks();

    const callingState = useCallCallingState();
    const navigate = useNavigate();

    if (callingState === CallingState.LEFT) return navigate("/");

    return (
        <StreamTheme>
            <SpeakerLayout />
            <CallControls />
        </StreamTheme>
    );
};

export default CallPage;