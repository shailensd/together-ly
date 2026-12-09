import { MessageSimple, useChannelStateContext, useMessageContext } from "stream-chat-react";
import { useQuery } from "@tanstack/react-query";
import { getContextEntries } from "../../lib/api";

// Renders the normal message and, if it was added to the squad's context, a small marker.
// It shares the context panel's default query key, so the marker updates the moment a
// message is added (AddToContextModal invalidates that key) and costs no extra request.
const ContextAwareMessage = (props) => {
    const { channel } = useChannelStateContext();
    // The message arrives through context, not as a prop.
    const { message } = useMessageContext();
    const squadId = channel.data?.squadId;

    const { data: entries } = useQuery({
        queryKey: ["squad-context", squadId, "", false],
        queryFn: () => getContextEntries(squadId, "", false),
        enabled: !!squadId,
    });

    const entry = entries?.find((e) => e.sourceMessageId === message.id);

    return (
        <div className={entry ? "message-in-context" : undefined}>
            <MessageSimple {...props} />
            {entry && <span className="in-context-badge">in context · {entry.tag}</span>}
        </div>
    );
};

export default ContextAwareMessage;
