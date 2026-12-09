import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { CopyIcon, XIcon } from "lucide-react";
import { createAccessToken, getAccessTokens, getApiErrorMessage, revokeAccessToken } from "../../lib/api";
import { buildSetupSnippets } from "../../lib/mcp";

const formatDate = (d) => (d ? new Date(d).toLocaleDateString() : "never");

const CopyBlock = ({ label, value }) => {
    const copy = async () => {
        await navigator.clipboard.writeText(value);
        toast.success("Copied");
    };
    return (
        <div className="mb-3">
            <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] uppercase tracking-widest text-muted">{label}</span>
                <button onClick={copy} className="icon-btn" title="Copy" aria-label={`Copy ${label}`}>
                    <CopyIcon className="size-4" />
                </button>
            </div>
            <pre className="code-block">{value}</pre>
        </div>
    );
};

const AccessTokensModal = ({ onClose }) => {
    const [name, setName] = useState("");
    const [expiresInDays, setExpiresInDays] = useState(90);
    // Held only in this component's state: closing the modal discards it for good.
    const [newToken, setNewToken] = useState(null);
    const queryClient = useQueryClient();

    const { data: tokens = [], isLoading } = useQuery({
        queryKey: ["access-tokens"],
        queryFn: getAccessTokens,
        // AI tools use tokens while this is open, so keep "last used" fresh.
        refetchInterval: 10_000,
    });

    const create = useMutation({
        mutationFn: createAccessToken,
        onSuccess: (data) => {
            setNewToken(data);
            setName("");
            queryClient.invalidateQueries({ queryKey: ["access-tokens"] });
        },
        onError: (err) => toast.error(getApiErrorMessage(err, "Could not create the token")),
    });

    const revoke = useMutation({
        mutationFn: revokeAccessToken,
        onSuccess: () => {
            toast.success("Token revoked");
            queryClient.invalidateQueries({ queryKey: ["access-tokens"] });
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
    });

    const snippets = newToken ? buildSetupSnippets(newToken.token) : null;

    return (
        <div className="modal-overlay">
            <div className="modal modal--wide">
                <div className="modal__header">
                    <h2>connect your ai tools</h2>
                    <button onClick={onClose} className="modal__close" aria-label="Close">
                        <XIcon className="size-4" />
                    </button>
                </div>

                <div className="modal__body">
                    <p className="text-muted mb-4">
                        An access token lets an AI tool on your computer (Claude Code, Cursor, ...) read your squads&apos;
                        shared context. It can only read, and only squads you belong to. Treat it like a password.
                    </p>

                    {newToken && (
                        <div className="border border-amber bg-amber/10 p-4 mb-4">
                            <div className="text-amber font-bold mb-3">
                                ! copy your token now. it will not be shown again.
                            </div>
                            <CopyBlock label="Token" value={newToken.token} />
                            <CopyBlock label="Claude Code (run in a terminal)" value={snippets.claudeCode} />
                            <CopyBlock label="Cursor (add to your MCP config)" value={snippets.cursor} />
                            <button className="btn btn-secondary" onClick={() => setNewToken(null)}>
                                i&apos;ve saved it
                            </button>
                        </div>
                    )}

                    <form
                        className="flex flex-wrap items-end gap-3 mb-6"
                        onSubmit={(e) => {
                            e.preventDefault();
                            create.mutate({ name, expiresInDays: Number(expiresInDays) });
                        }}
                    >
                        <div className="flex-1 min-w-48">
                            <label htmlFor="token-name" className="block text-[11px] uppercase tracking-widest text-muted mb-1">
                                token name
                            </label>
                            <input
                                id="token-name"
                                className="form-input"
                                placeholder="e.g. my laptop"
                                maxLength={60}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                        </div>
                        <div>
                            <label htmlFor="token-expiry" className="block text-[11px] uppercase tracking-widest text-muted mb-1">
                                expires in
                            </label>
                            <select
                                id="token-expiry"
                                className="form-input"
                                value={expiresInDays}
                                onChange={(e) => setExpiresInDays(e.target.value)}
                            >
                                <option value={7}>7 days</option>
                                <option value={30}>30 days</option>
                                <option value={90}>90 days</option>
                                <option value={365}>1 year</option>
                            </select>
                        </div>
                        <button type="submit" className="btn btn-primary" disabled={!name.trim() || create.isPending}>
                            {create.isPending ? "creating..." : "create token"}
                        </button>
                    </form>

                    <div className="text-[11px] uppercase tracking-widest text-muted mb-2">// your tokens</div>
                    {isLoading && <p className="text-muted cursor">loading</p>}
                    {!isLoading && tokens.length === 0 && <p className="text-muted">no active tokens.</p>}
                    {tokens.map((t) => (
                        <div key={t.id} className="flex items-center gap-3 py-3 border-b border-line last:border-b-0">
                            <div className="flex-1">
                                <div className="text-fg font-bold">{t.name}</div>
                                <div className="text-xs text-muted">
                                    <code>{t.displayPrefix}…</code> · created {formatDate(t.createdAt)} · expires{" "}
                                    {formatDate(t.expiresAt)} · last used {formatDate(t.lastUsedAt)}
                                </div>
                            </div>
                            <button
                                className="link-danger"
                                disabled={revoke.isPending}
                                onClick={() => revoke.mutate(t.id)}
                            >
                                revoke
                            </button>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default AccessTokensModal;
