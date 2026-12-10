import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { DownloadIcon, XIcon } from "lucide-react";
import { exportContextMarkdown, getApiErrorMessage, getContextEntries } from "../../lib/api";
import { downloadBlob } from "../../lib/download";
import { CONTEXT_TAGS } from "../../lib/contextTags";
import ContextEntryCard from "./ContextEntryCard";

const ContextPanel = ({ squadId, onClose }) => {
    const [tagFilter, setTagFilter] = useState("");
    const [showReplaced, setShowReplaced] = useState(false);

    // Filter and toggle are part of the query key, so each combination is cached separately.
    const { data: entries = [], isLoading, isError, error, refetch } = useQuery({
        queryKey: ["squad-context", squadId, tagFilter, showReplaced],
        queryFn: () => getContextEntries(squadId, tagFilter, showReplaced),
    });

    // Entries that could replace another one: the active entries currently shown.
    const activeEntries = entries.filter((e) => e.status === "active");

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
                            title="Download as Markdown for your AI tools (replaced entries are left out)"
                        >
                            <DownloadIcon className="size-4" />
                            {download.isPending ? "preparing..." : "download .md"}
                        </button>
                        <button onClick={onClose} className="modal__close" aria-label="Close">
                            <XIcon className="size-4" />
                        </button>
                    </div>
                </div>

                <div className="px-[18px] pt-4 flex flex-wrap items-center gap-2">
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

                    <label className="ml-auto flex items-center gap-2 text-xs text-muted cursor-pointer">
                        <input
                            type="checkbox"
                            className="accent-accent"
                            checked={showReplaced}
                            onChange={(e) => setShowReplaced(e.target.checked)}
                        />
                        show replaced
                    </label>
                </div>

                <div className="modal__body">
                    {isLoading && <p className="text-muted cursor">loading</p>}

                    {isError && (
                        <div className="flex flex-col items-start gap-2">
                            <p className="text-danger">{getApiErrorMessage(error, "could not load the context")}</p>
                            <button className="btn btn-secondary btn-small" onClick={() => refetch()}>
                                try again
                            </button>
                        </div>
                    )}

                    {!isLoading && !isError && entries.length === 0 && (
                        <p className="text-muted">
                            nothing here yet. open a message&apos;s menu and choose &quot;Add to context&quot; to share
                            it with the squad&apos;s AI tools.
                        </p>
                    )}

                    {entries.map((entry) => (
                        <ContextEntryCard
                            key={entry._id}
                            squadId={squadId}
                            entry={entry}
                            entries={entries}
                            replacements={activeEntries.filter((e) => e._id !== entry._id)}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
};

export default ContextPanel;
