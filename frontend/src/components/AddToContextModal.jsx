import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { XIcon } from "lucide-react";
import { addContextEntry, getApiErrorMessage } from "../../lib/api";
import { CONTEXT_TAGS } from "../../lib/contextTags";

// Shows exactly what will be saved, then asks for a tag. Only message.id and the tag
// are sent to the server; the text shown here is for the user to confirm, not what is stored.
const AddToContextModal = ({ squadId, message, onClose }) => {
    const [tag, setTag] = useState("note");
    const queryClient = useQueryClient();

    const mutation = useMutation({
        mutationFn: () => addContextEntry(squadId, { messageId: message.id, tag }),
        onSuccess: () => {
            toast.success("Added to the squad context");
            queryClient.invalidateQueries({ queryKey: ["squad-context", squadId] });
            onClose();
        },
        // Includes the server's explanation, e.g. when the secret scanner blocks a message.
        onError: (err) => toast.error(getApiErrorMessage(err, "Could not add to context")),
    });

    return (
        <div className="modal-overlay">
            <div className="modal">
                <div className="modal__header">
                    <h2>add to context</h2>
                    <button onClick={onClose} className="modal__close" aria-label="Close">
                        <XIcon className="size-4" />
                    </button>
                </div>

                <div className="modal__body">
                    <div className="border border-line-strong bg-bg p-3 mb-4">
                        <div className="text-xs text-accent mb-1">{message.user?.name ?? message.user?.id}</div>
                        <p className="text-fg whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                            {message.text}
                        </p>
                    </div>

                    <div className="text-[11px] uppercase tracking-widest text-muted mb-2">// what kind of context is this?</div>
                    <div className="flex flex-wrap gap-2 mb-2">
                        {CONTEXT_TAGS.map((t) => (
                            <button
                                key={t.value}
                                type="button"
                                onClick={() => setTag(t.value)}
                                className={`chip cursor-pointer ${
                                    tag === t.value ? `${t.className} bg-current/15 font-bold` : "text-muted hover:text-fg"
                                }`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                    <p className="text-xs text-muted">
                        Everyone in the squad, and their AI tools, will see this. Don&apos;t add secrets.
                    </p>
                </div>

                <div className="modal__footer">
                    <button className="btn btn-secondary" onClick={onClose}>
                        cancel
                    </button>
                    <button className="btn btn-primary" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? "adding..." : "add to context"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default AddToContextModal;
