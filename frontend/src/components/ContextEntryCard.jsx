import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
    getApiErrorMessage,
    refreshContextEntry,
    removeContextEntry,
    restoreContextEntry,
    supersedeContextEntry,
    updateContextTag,
} from "../../lib/api";
import { CONTEXT_TAGS, tagStyle } from "../../lib/contextTags";

// One-line description of an entry, used in the "replace with..." menu.
const snippet = (e) => {
    const flat = e.text.replace(/\s+/g, " ");
    return `[${e.tag}] ${e.senderName}: ${flat.length > 48 ? `${flat.slice(0, 48)}…` : flat}`;
};

// One context entry plus its actions. Local state ("mode") tracks whether the person is
// choosing a new tag or a replacement, so opening one entry's menu never affects another.
const ContextEntryCard = ({ squadId, entry, replacements, entries }) => {
    const [mode, setMode] = useState(null); // null | "retag" | "replace"
    const [replacementId, setReplacementId] = useState("");
    const queryClient = useQueryClient();

    const isReplaced = entry.status === "superseded";
    const replacedBy = isReplaced ? entries.find((e) => e._id === entry.supersededBy) : null;
    const style = tagStyle(entry.tag);

    // Prefix match: refreshes every cached filter of this squad's context.
    const refresh = () => queryClient.invalidateQueries({ queryKey: ["squad-context", squadId] });
    const onDone = (message) => () => {
        if (message) toast.success(message);
        setMode(null);
        setReplacementId("");
        refresh();
    };
    const onFail = (err) => toast.error(getApiErrorMessage(err));

    const retag = useMutation({
        mutationFn: (tag) => updateContextTag(squadId, entry._id, tag),
        onSuccess: onDone("Tag updated"),
        onError: onFail,
    });
    const supersede = useMutation({
        mutationFn: () => supersedeContextEntry(squadId, entry._id, replacementId),
        onSuccess: onDone("Marked as replaced"),
        onError: onFail,
    });
    const restore = useMutation({
        mutationFn: () => restoreContextEntry(squadId, entry._id),
        onSuccess: onDone("Restored"),
        onError: onFail,
    });
    const checkSource = useMutation({
        mutationFn: () => refreshContextEntry(squadId, entry._id),
        onSuccess: (data) => {
            toast.success(data.changed ? "Updated from the chat message" : "Already matches the chat message");
            refresh();
        },
        // The server explains why (original deleted, or the edit now contains a secret).
        onError: onFail,
    });
    const remove = useMutation({
        mutationFn: () => removeContextEntry(squadId, entry._id),
        onSuccess: onDone("Removed from context"),
        onError: onFail,
    });

    const busy = [retag, supersede, restore, checkSource, remove].some((m) => m.isPending);

    return (
        <div className={`border-b border-line last:border-b-0 py-3 ${isReplaced ? "opacity-60" : ""}`}>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className={`chip ${style.className}`}>{style.label}</span>
                {isReplaced && <span className="chip text-amber">replaced</span>}
                <span className="text-fg font-bold">{entry.senderName}</span>
                <span className="text-xs text-muted">{new Date(entry.sourceTimestamp).toLocaleString()}</span>
            </div>

            <p className="text-fg whitespace-pre-wrap break-words border-l-2 border-line-strong pl-3">{entry.text}</p>

            <p className="text-xs text-muted mt-1">
                added by {entry.addedByName}
                {entry.refreshedAt && <span> · updated from chat {new Date(entry.refreshedAt).toLocaleDateString()}</span>}
            </p>

            {isReplaced && (
                <p className="text-xs text-amber mt-1">
                    → replaced by {replacedBy ? snippet(replacedBy) : "a newer entry"}
                </p>
            )}

            {/* Choosing a new tag */}
            {mode === "retag" && (
                <div className="flex flex-wrap items-center gap-2 mt-2">
                    <span className="text-xs text-muted">new tag:</span>
                    {CONTEXT_TAGS.filter((t) => t.value !== entry.tag).map((t) => (
                        <button
                            key={t.value}
                            className={`chip cursor-pointer ${t.className}`}
                            disabled={busy}
                            onClick={() => retag.mutate(t.value)}
                        >
                            {t.label}
                        </button>
                    ))}
                    <button className="link-action" onClick={() => setMode(null)}>
                        cancel
                    </button>
                </div>
            )}

            {/* Choosing the entry that replaces this one */}
            {mode === "replace" && (
                <div className="flex flex-wrap items-center gap-2 mt-2">
                    <label htmlFor={`replace-${entry._id}`} className="text-xs text-muted">
                        replaced by:
                    </label>
                    <select
                        id={`replace-${entry._id}`}
                        className="form-input !w-auto max-w-full flex-1 min-w-48"
                        value={replacementId}
                        onChange={(e) => setReplacementId(e.target.value)}
                    >
                        <option value="">choose a newer entry…</option>
                        {replacements.map((r) => (
                            <option key={r._id} value={r._id}>
                                {snippet(r)}
                            </option>
                        ))}
                    </select>
                    <button
                        className="btn btn-primary btn-small"
                        disabled={!replacementId || busy}
                        onClick={() => supersede.mutate()}
                    >
                        replace
                    </button>
                    <button className="link-action" onClick={() => setMode(null)}>
                        cancel
                    </button>
                </div>
            )}

            {mode === null && (
                <div className="flex flex-wrap items-center gap-4 mt-2">
                    {isReplaced ? (
                        <button className="link-action" disabled={busy} onClick={() => restore.mutate()}>
                            restore
                        </button>
                    ) : (
                        <>
                            <button className="link-action" disabled={busy} onClick={() => setMode("retag")}>
                                change tag
                            </button>
                            <button
                                className="link-action"
                                disabled={busy || replacements.length === 0}
                                title={replacements.length === 0 ? "There is no other active entry to replace it with" : undefined}
                                onClick={() => setMode("replace")}
                            >
                                replace
                            </button>
                            <button
                                className="link-action"
                                disabled={busy}
                                title="Re-read the original chat message in case its author edited it"
                                onClick={() => checkSource.mutate()}
                            >
                                {checkSource.isPending ? "checking…" : "check source"}
                            </button>
                        </>
                    )}
                    <button className="link-danger ml-auto" disabled={busy} onClick={() => remove.mutate()}>
                        remove
                    </button>
                </div>
            )}
        </div>
    );
};

export default ContextEntryCard;
