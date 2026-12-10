import { useEffect, useState } from "react";
import { StreamVideoClient } from "@stream-io/video-react-sdk";
import { useUser } from "@clerk/clerk-react";
import { useQuery } from "@tanstack/react-query";
import { getStreamToken } from "../../lib/api";

const STREAM_API_KEY = import.meta.env.VITE_STREAM_API_KEY;

// Keeps the signed-in user connected to Stream Video while the app is open, so an incoming call
// can ring. Being connected does not put anyone in a call: joining is a separate step.
export const useVideoClient = () => {
    const { user } = useUser();
    const [client, setClient] = useState(null);

    // Same query key as the chat connection, so the token is fetched once and shared.
    const { data: tokenData } = useQuery({
        queryKey: ["streamToken"],
        queryFn: getStreamToken,
        enabled: !!user?.id,
    });

    const userId = user?.id;
    const userName = user?.fullName ?? user?.username ?? userId;
    const userImage = user?.imageUrl ?? undefined;
    const token = tokenData?.token;

    useEffect(() => {
        if (!token || !userId || !STREAM_API_KEY) return;
        let cancelled = false;
        const videoClient = new StreamVideoClient({
            apiKey: STREAM_API_KEY,
            user: { id: userId, name: userName, image: userImage },
            token,
        });
        // Handed to state after the effect body (not inside it), like the chat connection does.
        Promise.resolve().then(() => {
            if (!cancelled) setClient(videoClient);
        });
        return () => {
            cancelled = true;
            setClient(null);
            videoClient.disconnectUser().catch(() => {});
        };
    }, [token, userId, userName, userImage]);

    return client;
};
