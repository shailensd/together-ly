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
                <span className="text-xs font-medium text-gray-600">{label}</span>
                <button onClick={copy} className="p-1 hover:bg-gray-200 rounded" title="Copy">
                    <CopyIcon className="size-4" />
                </button>
            </div>
            <pre className="text-xs bg-gray-50 border border-gray-200 rounded p-2 overflow-x-auto whitespace-pre-wrap break-all">
                {value}
            </pre>
        </div>
    );
};

const AccessTokensModal = ({ onClose }) => {
    const [name, setName] = useState("");
    const [expiresInDays, setExpiresInDays] = useState(90);
    // Held only in this component's state: closing the modal discards it for good.
    const [newToken, setNewToken] = useState(null);
    const queryClient = useQueryClient();

    const { data: tokens = [], isLoading } = useQuery({ queryKey: ["access-tokens"], queryFn: getAccessTokens });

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between border-b px-6 py-4">
                    <h2 className="text-2xl font-semibold">Connect your AI tools</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
                        <XIcon className="w-5 h-5" />
                    </button>
                </div>

                <div className="px-6 py-4 overflow-y-auto">
                    <p className="text-sm text-gray-600 mb-4">
                        An access token lets an AI tool on your computer (Claude Code, Cursor, ...) read your squads&apos;
                        shared context. It can only read, and only squads you belong to. Treat it like a password.
                    </p>

                    {newToken && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 mb-4">
                            <div className="text-sm font-semibold text-amber-900 mb-2">
                                Copy your token now. It will not be shown again.
                            </div>
                            <CopyBlock label="Token" value={newToken.token} />
                            <CopyBlock label="Claude Code (run in a terminal)" value={snippets.claudeCode} />
                            <CopyBlock label="Cursor (add to your MCP config)" value={snippets.cursor} />
                            <button className="btn btn-secondary" onClick={() => setNewToken(null)}>
                                I&apos;ve saved it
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
                            <label htmlFor="token-name" className="block text-xs font-medium text-gray-600 mb-1">
                                Token name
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
                            <label htmlFor="token-expiry" className="block text-xs font-medium text-gray-600 mb-1">
                                Expires in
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
                            {create.isPending ? "Creating..." : "Create token"}
                        </button>
                    </form>

                    <div className="text-sm font-semibold mb-2">Your tokens</div>
                    {isLoading && <p className="text-sm text-gray-500">Loading...</p>}
                    {!isLoading && tokens.length === 0 && <p className="text-sm text-gray-500">No active tokens.</p>}
                    {tokens.map((t) => (
                        <div key={t.id} className="flex items-center gap-3 py-3 border-b border-gray-200 last:border-b-0">
                            <div className="flex-1">
                                <div className="text-sm font-medium text-gray-800">{t.name}</div>
                                <div className="text-xs text-gray-500">
                                    <code>{t.displayPrefix}…</code> · created {formatDate(t.createdAt)} · expires{" "}
                                    {formatDate(t.expiresAt)} · last used {formatDate(t.lastUsedAt)}
                                </div>
                            </div>
                            <button
                                className="text-sm text-red-600 hover:underline"
                                disabled={revoke.isPending}
                                onClick={() => revoke.mutate(t.id)}
                            >
                                Revoke
                            </button>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default AccessTokensModal;
