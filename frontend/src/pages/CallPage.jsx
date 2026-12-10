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

    // Primitives only: depending on the whole Clerk `user` object re-ran this effect whenever its
    // reference changed, which could join the call a second time as the same person.
    const token = tokenData?.token;
    const userId = user?.id;
    const userName = user?.fullName;
    const userImage = user?.imageUrl;

    useEffect(() => {
        // tokenData is undefined until the token request finishes; this effect runs before that.
        if (!token || !userId || !callId) return;

        // Each run owns its own client and call. If the effect runs again (React runs effects twice
        // in development, and dependencies can change), the cleanup below leaves the first call so
        // the same person never has two seats in the room.
        let cancelled = false;
        let videoClient;
        let callInstance;

        const initCall = async () => {
            try {
                videoClient = new StreamVideoClient({
                    apiKey: STREAM_API_KEY,
                    user: { id: userId, name: userName, image: userImage },
                    token,
                });

                // The call id is the squad's chat channel id ("squad-<squad id>"). The server checks that
                // we are a member and makes us a member of the call room, which only members may join.
                const squadId = callId.replace(/^squad-/, "");
                const room = await joinSquadCall(squadId);
                if (cancelled) return;

                callInstance = videoClient.call(room.callType, room.callId);
                if (audioOnly) await callInstance.camera.disable();
                await callInstance.join();
                if (cancelled) return; // cleanup already left the call

                setClient(videoClient);
                setCall(callInstance);
            } catch (error) {
                if (cancelled) return;
                console.log("Error init call:", error);
                toast.error(error?.response ? getApiErrorMessage(error) : "Cannot connect to the call.");
            } finally {
                if (!cancelled) setIsConnecting(false);
            }
        };

        initCall();

        return () => {
            cancelled = true;
            setClient(null);
            setCall(null);
            callInstance?.leave().catch(() => {});
            videoClient?.disconnectUser().catch(() => {});
        };
    }, [token, userId, userName, userImage, callId, audioOnly]);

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