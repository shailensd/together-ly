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
        <div className="modal-overlay">
            <div className="modal modal--wide">
                <div className="modal__header">
                    <h2>squad context</h2>
                    <div className="flex items-center gap-3">
                        <button
                            className="btn btn-secondary btn-small"
                            disabled={download.isPending}
                            onClick={() => download.mutate()}
                            title="Download as Markdown for your AI tools"
                        >
                            <DownloadIcon className="size-4" />
                            {download.isPending ? "preparing..." : "download .md"}
                        </button>
                        <button onClick={onClose} className="modal__close" aria-label="Close">
                            <XIcon className="size-4" />
                        </button>
                    </div>
                </div>

                <div className="px-[18px] pt-4 flex flex-wrap gap-2">
                    <button
                        onClick={() => setTagFilter("")}
                        className={`chip cursor-pointer ${tagFilter === "" ? "bg-fg text-bg" : "text-muted hover:text-fg"}`}
                    >
                        all
                    </button>
                    {CONTEXT_TAGS.map((t) => (
                        <button
                            key={t.value}
                            onClick={() => setTagFilter(t.value)}
                            className={`chip cursor-pointer ${tagFilter === t.value ? `${t.className} bg-current/15 font-bold` : "text-muted hover:text-fg"}`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                <div className="modal__body">
                    {isLoading && <p className="text-muted cursor">loading</p>}

                    {!isLoading && entries.length === 0 && (
                        <p className="text-muted">
                            nothing here yet. open a message&apos;s menu and choose &quot;Add to context&quot; to share
                            it with the squad&apos;s AI tools.
                        </p>
                    )}

                    {entries.map((entry) => {
                        const style = tagStyle(entry.tag);
                        return (
                            <div key={entry._id} className="border-b border-line last:border-b-0 py-3">
                                <div className="flex items-center gap-2 mb-1">
                                    <span className={`chip ${style.className}`}>{style.label}</span>
                                    <span className="text-fg font-bold">{entry.senderName}</span>
                                    <span className="text-xs text-muted">
                                        {new Date(entry.sourceTimestamp).toLocaleString()}
                                    </span>
                                    <button
                                        className="link-danger ml-auto"
                                        disabled={remove.isPending}
                                        onClick={() => remove.mutate(entry._id)}
                                    >
                                        remove
                                    </button>
                                </div>
                                <p className="text-fg whitespace-pre-wrap break-words border-l-2 border-line-strong pl-3">{entry.text}</p>
                                <p className="text-xs text-muted mt-1">added by {entry.addedByName}</p>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default ContextPanel;
