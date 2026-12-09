import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { DownloadIcon, XIcon } from "lucide-react";
import {
    exportContextMarkdown,
    getApiErrorMessage,
    getContextEntries,
    removeContextEntry,
} from "../../lib/api";
import { downloadBlob } from "../../lib/download";
import { CONTEXT_TAGS, tagStyle } from "../../lib/contextTags";

const ContextPanel = ({ squadId, onClose }) => {
    const [tagFilter, setTagFilter] = useState("");
    const queryClient = useQueryClient();

    // The filter is part of the query key, so each filter is cached separately.
    const { data: entries = [], isLoading } = useQuery({
        queryKey: ["squad-context", squadId, tagFilter],
        queryFn: () => getContextEntries(squadId, tagFilter),
    });

    const remove = useMutation({
        mutationFn: (entryId) => removeContextEntry(squadId, entryId),
        onSuccess: () => {
            toast.success("Removed from context");
            // Prefix match: refreshes every cached filter of this squad's context.
            queryClient.invalidateQueries({ queryKey: ["squad-context", squadId] });
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
    });

    const download = useMutation({
        mutationFn: () => exportContextMarkdown(squadId),
        onSuccess: (blob) => downloadBlob(blob, "team-context.md"),
        onError: (err) => toast.error(getApiErrorMessage(err, "Could not download the context")),
    });

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4">
                <div className="flex items-center justify-between border-b px-6 py-4">
                    <h2 className="text-2xl font-semibold">Squad context</h2>
                    <div className="flex items-center gap-3">
                        <button
                            className="btn btn-secondary flex items-center gap-2"
                            disabled={download.isPending}
                            onClick={() => download.mutate()}
                            title="Download as Markdown for your AI tools"
                        >
                            <DownloadIcon className="size-4" />
                            {download.isPending ? "Preparing..." : "Download .md"}
                        </button>
                        <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
                            <XIcon className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                <div className="px-6 pt-4 flex flex-wrap gap-2">
                    <button
                        onClick={() => setTagFilter("")}
                        className={`px-3 py-1 rounded-full text-sm border ${tagFilter === "" ? "bg-gray-800 text-white" : "border-gray-300 text-gray-600"}`}
                    >
                        All
                    </button>
                    {CONTEXT_TAGS.map((t) => (
                        <button
                            key={t.value}
                            onClick={() => setTagFilter(t.value)}
                            className={`px-3 py-1 rounded-full text-sm border ${tagFilter === t.value ? `${t.className} border-current font-medium` : "border-gray-300 text-gray-600"}`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                <div className="px-6 py-4 max-h-[28rem] overflow-y-auto">
                    {isLoading && <p className="text-sm text-gray-500">Loading...</p>}

                    {!isLoading && entries.length === 0 && (
                        <p className="text-sm text-gray-500">
                            Nothing here yet. Open a message&apos;s menu and choose &quot;Add to context&quot; to share
                            it with the squad&apos;s AI tools.
                        </p>
                    )}

                    {entries.map((entry) => {
                        const style = tagStyle(entry.tag);
                        return (
                            <div key={entry._id} className="border-b border-gray-200 last:border-b-0 py-3">
                                <div className="flex items-center gap-2 mb-1">
                                    <span className={`text-xs px-2 py-0.5 rounded-full ${style.className}`}>{style.label}</span>
                                    <span className="text-sm font-medium text-gray-800">{entry.senderName}</span>
                                    <span className="text-xs text-gray-500">
                                        {new Date(entry.sourceTimestamp).toLocaleString()}
                                    </span>
                                    <button
                                        className="ml-auto text-sm text-red-600 hover:underline"
                                        disabled={remove.isPending}
                                        onClick={() => remove.mutate(entry._id)}
                                    >
                                        Remove
                                    </button>
                                </div>
                                <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{entry.text}</p>
                                <p className="text-xs text-gray-500 mt-1">Added by {entry.addedByName}</p>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default ContextPanel;
