import { useState } from "react";
import { useSearchParams } from "react-router";
import { useUser } from "@clerk/clerk-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { CopyIcon, XIcon } from "lucide-react";
import {
    closeSquad,
    archiveSquad,
    unarchiveSquad,
    deleteSquad,
    extendSquadDeadline,
    approveSquadMember,
    getApiErrorMessage,
    getSquad,
    getSquadMembers,
    removeSquadMember,
} from "../../lib/api";
import { squadClock, toLocalInputValue } from "../../lib/time";

// Shows the squad's goal, deadline and members. Owners also see the invite code
// and pending join requests. NOTE: hiding buttons here is only convenience;
// the backend independently enforces who may approve or remove people.
const SquadPanel = ({ squadId, onClose }) => {
    const { user } = useUser();
    const queryClient = useQueryClient();
    const [, setSearchParams] = useSearchParams();

    const { data: squad } = useQuery({ queryKey: ["squad", squadId], queryFn: () => getSquad(squadId) });
    const { data: members = [] } = useQuery({
        queryKey: ["squad-members", squadId],
        queryFn: () => getSquadMembers(squadId),
    });

    const isOwner = squad?.ownerId === user?.id;
    const active = members.filter((m) => m.status === "active");
    const pending = members.filter((m) => m.status === "requested");

    const [confirmingClose, setConfirmingClose] = useState(false);
    const close = useMutation({
        mutationFn: () => closeSquad(squadId),
        onSuccess: () => {
            toast.success("Squad closed");
            setConfirmingClose(false);
            queryClient.invalidateQueries({ queryKey: ["squad", squadId] });
            queryClient.invalidateQueries({ queryKey: ["squad-tasks", squadId] });
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err));
            setConfirmingClose(false);
        },
    });
    // Archive hides a closed squad from everyone's list (reversible). Delete removes it for good,
    // and asks the owner to type the squad's name first so it cannot happen by a stray click.
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [typedName, setTypedName] = useState("");
    const leaveSquad = () => {
        queryClient.invalidateQueries({ queryKey: ["squad", squadId] });
        setSearchParams({});
        onClose();
    };
    const archive = useMutation({
        mutationFn: () => (squad.status === "archived" ? unarchiveSquad(squadId) : archiveSquad(squadId)),
        onSuccess: () => {
            if (squad.status === "archived") {
                toast.success("Squad restored");
                queryClient.invalidateQueries({ queryKey: ["squad", squadId] });
            } else {
                toast.success("Squad archived");
                leaveSquad();
            }
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
    });
    // Leave the squad view BEFORE deleting: Stream tells an open chat its channel was deleted, and
    // a chat view still showing it crashes the page. Toasts are global, so they still show after
    // this panel has gone.
    const [deleting, setDeleting] = useState(false);
    const destroy = async () => {
        setDeleting(true);
        setSearchParams({});
        onClose();
        try {
            await deleteSquad(squadId);
            queryClient.removeQueries({ queryKey: ["squad", squadId] });
            toast.success("Squad deleted");
        } catch (err) {
            toast.error(getApiErrorMessage(err));
        }
    };

    // Extending is open to the owner while the squad is running, and after it closed BECAUSE the
    // deadline passed (that reopens it). A squad the owner closed by hand cannot be extended.
    const [extending, setExtending] = useState(false);
    const [newDeadline, setNewDeadline] = useState("");
    const [minDeadline, setMinDeadline] = useState(undefined);
    const extend = useMutation({
        mutationFn: () => extendSquadDeadline(squadId, new Date(newDeadline).toISOString()),
        onSuccess: () => {
            toast.success("Deadline extended");
            setExtending(false);
            queryClient.invalidateQueries({ queryKey: ["squad", squadId] });
            queryClient.invalidateQueries({ queryKey: ["squad-tasks", squadId] });
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
    });
    const startExtending = () => {
        // Suggest one more day past whichever is later: the current deadline or now.
        const base = Math.max(new Date(squad.deadline).getTime(), Date.now());
        setMinDeadline(toLocalInputValue(new Date(base)));
        setNewDeadline(toLocalInputValue(new Date(base + 24 * 3600 * 1000)));
        setExtending(true);
    };

    const isClosed = squad && !["open", "active"].includes(squad.status);

    const refresh = () => queryClient.invalidateQueries({ queryKey: ["squad-members", squadId] });

    const approve = useMutation({
        mutationFn: (userId) => approveSquadMember(squadId, userId),
        onSuccess: () => {
            toast.success("Member approved");
            refresh();
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
    });

    const remove = useMutation({
        mutationFn: (userId) => removeSquadMember(squadId, userId),
        onSuccess: (_data, userId) => {
            refresh();
            if (userId === user?.id) {
                // I left: this squad is no longer mine, so close it.
                setSearchParams({});
                onClose();
            }
        },
        onError: (err) => toast.error(getApiErrorMessage(err)),
    });

    const copyCode = async () => {
        await navigator.clipboard.writeText(squad.inviteCode);
        toast.success("Invite code copied");
    };

    const Avatar = ({ member }) =>
        member.image ? (
            <img src={member.image} alt="" className="size-8 object-cover border border-line-strong" />
        ) : (
            <div className="size-8 border border-line-strong bg-panel2 flex items-center justify-center">
                <span className="text-accent">{member.name.charAt(0).toUpperCase()}</span>
            </div>
        );

    return (
        <div className="modal-overlay">
            <div className="modal">
                <div className="modal__header">
                    <h2>{squad?.title ?? "squad"}</h2>
                    <button onClick={onClose} className="modal__close" aria-label="Close">
                        <XIcon className="size-4" />
                    </button>
                </div>

                <div className="modal__body">
                    {squad && (
                        <div className="mb-4">
                            <p className="text-fg">{squad.goal}</p>
                            <p className="text-xs text-amber mt-2">
                                {squadClock(squad)} <span className="text-muted">·</span>{" "}
                                <span className="text-muted">
                                    {active.length}/{squad.maxMembers} members
                                </span>
                            </p>
                        </div>
                    )}

                    {isOwner && squad?.inviteCode && (
                        <div className="mb-4 border border-line-strong bg-bg p-3">
                            <div className="text-[11px] uppercase tracking-widest text-muted mb-1">
                                invite code (share privately)
                            </div>
                            <div className="flex items-center gap-2">
                                <code className="text-xs break-all flex-1 text-accent">{squad.inviteCode}</code>
                                <button onClick={copyCode} className="icon-btn" title="Copy" aria-label="Copy invite code">
                                    <CopyIcon className="size-4" />
                                </button>
                            </div>
                        </div>
                    )}

                    {isClosed && (
                        <p className="mb-4 text-amber text-xs">
                            this squad is closed: the chat, context, summaries and tasks are read-only.
                            {isOwner && squad.closedReason === "deadline" && " extend the deadline to reopen it."}
                        </p>
                    )}

                    {isOwner && squad && (!isClosed || squad.closedReason === "deadline") && (
                        <div className="mb-4">
                            {!extending ? (
                                <button className="link-action" onClick={startExtending}>
                                    extend deadline
                                </button>
                            ) : (
                                <div className="border border-line-strong p-3 flex flex-col gap-2">
                                    <label htmlFor="extend-deadline" className="text-[11px] uppercase tracking-widest text-muted">
                                        new deadline
                                    </label>
                                    <input
                                        id="extend-deadline"
                                        type="datetime-local"
                                        className="form-input"
                                        value={newDeadline}
                                        min={minDeadline}
                                        onChange={(e) => setNewDeadline(e.target.value)}
                                    />
                                    <div className="flex gap-3">
                                        <button
                                            className="btn btn-primary btn-small"
                                            disabled={!newDeadline || extend.isPending}
                                            onClick={() => extend.mutate()}
                                        >
                                            {extend.isPending ? "extending..." : isClosed ? "extend and reopen" : "extend"}
                                        </button>
                                        <button
                                            className="btn btn-secondary btn-small"
                                            disabled={extend.isPending}
                                            onClick={() => setExtending(false)}
                                        >
                                            cancel
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {isOwner && squad && !isClosed && (
                        <div className="mb-4">
                            {!confirmingClose ? (
                                <button className="link-danger" onClick={() => setConfirmingClose(true)}>
                                    close squad
                                </button>
                            ) : (
                                <div className="border border-danger/50 p-3 flex flex-col gap-2">
                                    <p className="text-xs text-fg">
                                        close this squad now? this cannot be undone. the chat, context, summaries and tasks
                                        become read-only for everyone. nothing is deleted.
                                    </p>
                                    <div className="flex gap-3">
                                        <button
                                            className="btn btn-primary btn-small"
                                            disabled={close.isPending}
                                            onClick={() => close.mutate()}
                                        >
                                            {close.isPending ? "closing..." : "yes, close it"}
                                        </button>
                                        <button
                                            className="btn btn-secondary btn-small"
                                            disabled={close.isPending}
                                            onClick={() => setConfirmingClose(false)}
                                        >
                                            cancel
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {isOwner && squad && isClosed && (
                        <div className="mb-4 flex flex-col gap-2">
                            <div className="flex gap-4">
                                <button className="link-action" disabled={archive.isPending} onClick={() => archive.mutate()}>
                                    {squad.status === "archived" ? "restore squad" : "archive squad"}
                                </button>
                                {!confirmingDelete && (
                                    <button className="link-danger" onClick={() => setConfirmingDelete(true)}>
                                        delete squad
                                    </button>
                                )}
                            </div>
                            {confirmingDelete && (
                                <div className="border border-danger/50 p-3 flex flex-col gap-2">
                                    <p className="text-xs text-fg">
                                        delete this squad for good? the chat, context, summaries, tasks and members are
                                        removed and this cannot be undone. type the squad name to confirm.
                                    </p>
                                    <input
                                        className="form-input"
                                        aria-label="type the squad name to confirm"
                                        placeholder={squad.title}
                                        value={typedName}
                                        onChange={(e) => setTypedName(e.target.value)}
                                    />
                                    <div className="flex gap-3">
                                        <button
                                            className="btn btn-primary btn-small"
                                            disabled={typedName !== squad.title || deleting}
                                            onClick={destroy}
                                        >
                                            {deleting ? "deleting..." : "delete forever"}
                                        </button>
                                        <button
                                            className="btn btn-secondary btn-small"
                                            disabled={deleting}
                                            onClick={() => {
                                                setConfirmingDelete(false);
                                                setTypedName("");
                                            }}
                                        >
                                            cancel
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {isOwner && pending.length > 0 && (
                        <div className="mb-4">
                            <div className="text-[11px] uppercase tracking-widest text-muted mb-2">// join requests</div>
                            {pending.map((m) => (
                                <div key={m.userId} className="flex items-center gap-3 py-2">
                                    <Avatar member={m} />
                                    <span className="flex-1">{m.name}</span>
                                    <button
                                        className="btn btn-primary btn-small"
                                        disabled={approve.isPending}
                                        onClick={() => approve.mutate(m.userId)}
                                    >
                                        approve
                                    </button>
                                    <button
                                        className="btn btn-secondary btn-small"
                                        disabled={remove.isPending}
                                        onClick={() => remove.mutate(m.userId)}
                                    >
                                        reject
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="text-[11px] uppercase tracking-widest text-muted mb-2">// members</div>
                    {active.map((m) => (
                        <div
                            key={m.userId}
                            className="flex items-center gap-3 py-2 border-b border-line last:border-b-0"
                        >
                            <Avatar member={m} />
                            <span className="text-fg flex-1">
                                {m.name}
                                {m.role === "owner" && <span className="ml-2 text-xs text-amber">[owner]</span>}
                            </span>
                            {isOwner && m.role !== "owner" && (
                                <button className="link-danger" onClick={() => remove.mutate(m.userId)}>
                                    remove
                                </button>
                            )}
                            {m.userId === user?.id && m.role !== "owner" && (
                                <button className="link-danger" onClick={() => remove.mutate(m.userId)}>
                                    leave
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default SquadPanel;
