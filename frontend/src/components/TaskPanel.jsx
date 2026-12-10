import { useState } from "react";
import { useUser } from "@clerk/clerk-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { XIcon } from "lucide-react";
import { createTask, deleteTask, getApiErrorMessage, getSquad, getSquadMembers, getTasks, updateTask } from "../../lib/api";

// Left to right across the board. `moves` are the buttons a card in that column offers.
const COLUMNS = [
    { status: "todo", title: "to do", className: "text-muted", moves: [{ label: "start", to: "doing" }] },
    {
        status: "doing",
        title: "in progress",
        className: "text-accent",
        moves: [
            { label: "back", to: "todo" },
            { label: "done", to: "done" },
        ],
    },
    { status: "done", title: "done", className: "text-cyan", moves: [{ label: "reopen", to: "todo" }] },
];

const TaskCard = ({ task, members, column, canDelete, locked, busy, onMove, onAssign, onDelete }) => (
    <li className="border border-line-strong p-2 flex flex-col gap-2">
        <span className="text-fg break-words">{task.title}</span>

        <select
            className="form-input !py-1 text-xs"
            aria-label={`owner of ${task.title}`}
            value={task.owner?.id ?? ""}
            disabled={locked || busy}
            onChange={(e) => onAssign(task, e.target.value || null)}
        >
            <option value="">unassigned</option>
            {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                    {m.name}
                </option>
            ))}
        </select>

        {!locked && (
            <div className="flex flex-wrap items-center gap-2">
                {column.moves.map((move) => (
                    <button
                        key={move.to}
                        className="btn btn-secondary btn-small"
                        disabled={busy}
                        onClick={() => onMove(task, move.to)}
                    >
                        {move.label}
                    </button>
                ))}
                {canDelete && (
                    <button className="link-danger ml-auto" disabled={busy} onClick={() => onDelete(task)}>
                        delete
                    </button>
                )}
            </div>
        )}
    </li>
);

const TaskPanel = ({ squadId, onClose }) => {
    const { user } = useUser();
    const queryClient = useQueryClient();
    const [title, setTitle] = useState("");
    const [newOwner, setNewOwner] = useState("");

    const { data: squad } = useQuery({ queryKey: ["squad", squadId], queryFn: () => getSquad(squadId) });
    const { data: allMembers = [] } = useQuery({ queryKey: ["squad-members", squadId], queryFn: () => getSquadMembers(squadId) });
    const { data: tasks, isLoading, isError, error, refetch } = useQuery({
        queryKey: ["squad-tasks", squadId],
        queryFn: () => getTasks(squadId),
    });

    const members = allMembers.filter((m) => m.status === "active");
    const isOwner = squad?.ownerId === user?.id;
    const locked = !!squad && !["open", "active"].includes(squad.status);

    // Every mutation returns the whole updated list, so the cache is replaced, not patched.
    const onSaved = (next) => queryClient.setQueryData(["squad-tasks", squadId], next);
    const onFail = (err) => {
        toast.error(getApiErrorMessage(err));
        // The board may have changed under us (a teammate moved it): show the truth again.
        queryClient.invalidateQueries({ queryKey: ["squad-tasks", squadId] });
    };

    const create = useMutation({
        mutationFn: () => createTask(squadId, { title: title.trim(), ownerId: newOwner || undefined }),
        onSuccess: (next) => {
            onSaved(next);
            setTitle("");
        },
        onError: onFail,
    });
    const update = useMutation({
        mutationFn: ({ task, changes }) => updateTask(squadId, task.id, changes),
        onSuccess: onSaved,
        onError: onFail,
    });
    const remove = useMutation({
        mutationFn: (task) => deleteTask(squadId, task.id),
        onSuccess: onSaved,
        onError: onFail,
    });

    const busy = update.isPending || remove.isPending;
    const total = tasks?.length ?? 0;
    const finished = tasks?.filter((t) => t.status === "done").length ?? 0;

    return (
        <div className="modal-overlay">
            <div className="modal modal--wide">
                <div className="modal__header">
                    <h2>task board</h2>
                    <button onClick={onClose} className="modal__close" aria-label="Close">
                        <XIcon className="size-4" />
                    </button>
                </div>

                <div className="modal__body flex flex-col gap-4">
                    {isLoading && <p className="text-muted cursor">loading</p>}

                    {isError && (
                        <div className="flex flex-col items-start gap-2">
                            <p className="text-danger">{getApiErrorMessage(error, "could not load the tasks")}</p>
                            <button className="btn btn-secondary btn-small" onClick={() => refetch()}>
                                try again
                            </button>
                        </div>
                    )}

                    {locked && <p className="text-amber">this squad is closed, so the board can no longer change.</p>}

                    {tasks && !locked && (
                        <form
                            className="flex flex-wrap items-end gap-2"
                            onSubmit={(e) => {
                                e.preventDefault();
                                if (title.trim()) create.mutate();
                            }}
                        >
                            <div className="flex-1 min-w-48">
                                <label htmlFor="task-title" className="block text-[11px] uppercase tracking-widest text-muted mb-1">
                                    new task
                                </label>
                                <input
                                    id="task-title"
                                    className="form-input"
                                    placeholder="what needs doing?"
                                    maxLength={140}
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                />
                            </div>
                            <div>
                                <label htmlFor="task-owner" className="block text-[11px] uppercase tracking-widest text-muted mb-1">
                                    owner
                                </label>
                                <select id="task-owner" className="form-input" value={newOwner} onChange={(e) => setNewOwner(e.target.value)}>
                                    <option value="">unassigned</option>
                                    {members.map((m) => (
                                        <option key={m.userId} value={m.userId}>
                                            {m.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <button type="submit" className="btn btn-primary" disabled={!title.trim() || create.isPending}>
                                {create.isPending ? "adding..." : "add task"}
                            </button>
                        </form>
                    )}

                    {tasks && (
                        <>
                            <p className="text-xs text-muted">
                                {total === 0 ? "no tasks yet. add the first one above." : `${finished} of ${total} done`}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                {COLUMNS.map((column) => {
                                    const items = tasks.filter((t) => t.status === column.status);
                                    return (
                                        <section key={column.status}>
                                            <div className={`text-xs uppercase tracking-widest mb-2 ${column.className}`}>
                                                // {column.title} ({items.length})
                                            </div>
                                            <ul className="flex flex-col gap-2">
                                                {items.map((task) => (
                                                    <TaskCard
                                                        key={task.id}
                                                        task={task}
                                                        members={members}
                                                        column={column}
                                                        locked={locked}
                                                        busy={busy}
                                                        canDelete={isOwner || task.createdBy === user?.id}
                                                        onMove={(t, status) => update.mutate({ task: t, changes: { status } })}
                                                        onAssign={(t, ownerId) => update.mutate({ task: t, changes: { ownerId } })}
                                                        onDelete={(t) => remove.mutate(t)}
                                                    />
                                                ))}
                                            </ul>
                                        </section>
                                    );
                                })}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default TaskPanel;
