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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4">
                <div className="flex items-center justify-between border-b px-6 py-4">
                    <h2 className="text-xl font-semibold">Add to context</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
                        <XIcon className="w-5 h-5" />
                    </button>
                </div>

                <div className="px-6 py-4">
                    <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 mb-4">
                        <div className="text-xs font-medium text-gray-500 mb-1">
                            {message.user?.name ?? message.user?.id}
                        </div>
                        <p className="text-sm text-gray-800 whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
                            {message.text}
                        </p>
                    </div>

                    <div className="text-sm font-semibold mb-2">What kind of context is this?</div>
                    <div className="flex flex-wrap gap-2 mb-2">
                        {CONTEXT_TAGS.map((t) => (
                            <button
                                key={t.value}
                                type="button"
                                onClick={() => setTag(t.value)}
                                className={`px-3 py-1 rounded-full text-sm border ${
                                    tag === t.value ? `${t.className} border-current font-medium` : "border-gray-300 text-gray-600"
                                }`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                    <p className="text-xs text-gray-500">
                        Everyone in the squad, and their AI tools, will see this. Don&apos;t add secrets.
                    </p>
                </div>

                <div className="flex justify-end gap-2 border-t px-6 py-4">
                    <button className="btn btn-secondary" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn btn-primary" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? "Adding..." : "Add to context"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default AddToContextModal;
