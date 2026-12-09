import { useSearchParams } from "react-router";
import { useUser } from "@clerk/clerk-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { CopyIcon, XIcon } from "lucide-react";
import {
    approveSquadMember,
    getApiErrorMessage,
    getSquad,
    getSquadMembers,
    removeSquadMember,
} from "../../lib/api";
import { formatTimeLeft } from "../../lib/time";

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
            <img src={member.image} alt={member.name} className="size-9 rounded-full object-cover" />
        ) : (
            <div className="size-9 rounded-full bg-gray-400 flex items-center justify-center">
                <span className="text-white">{member.name.charAt(0).toUpperCase()}</span>
            </div>
        );

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4">
                <div className="flex items-center justify-between border-b px-6 py-4">
                    <h2 className="text-2xl font-semibold">{squad?.title ?? "Squad"}</h2>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
                        <XIcon className="w-5 h-5" />
                    </button>
                </div>

                <div className="px-6 py-4 max-h-[28rem] overflow-y-auto">
                    {squad && (
                        <div className="mb-4">
                            <p className="text-sm text-gray-700">{squad.goal}</p>
                            <p className="text-sm text-gray-500 mt-1">
                                {formatTimeLeft(squad.deadline)} · {active.length}/{squad.maxMembers} members
                            </p>
                        </div>
                    )}

                    {isOwner && squad?.inviteCode && (
                        <div className="mb-4 rounded-lg bg-gray-50 border border-gray-200 p-3">
                            <div className="text-xs font-medium text-gray-500 mb-1">Invite code (share privately)</div>
                            <div className="flex items-center gap-2">
                                <code className="text-xs break-all flex-1">{squad.inviteCode}</code>
                                <button onClick={copyCode} className="p-1 hover:bg-gray-200 rounded" title="Copy">
                                    <CopyIcon className="size-4" />
                                </button>
                            </div>
                        </div>
                    )}

                    {isOwner && pending.length > 0 && (
                        <div className="mb-4">
                            <div className="text-sm font-semibold mb-2">Join requests</div>
                            {pending.map((m) => (
                                <div key={m.userId} className="flex items-center gap-3 py-2">
                                    <Avatar member={m} />
                                    <span className="text-sm flex-1">{m.name}</span>
                                    <button
                                        className="btn btn-primary"
                                        disabled={approve.isPending}
                                        onClick={() => approve.mutate(m.userId)}
                                    >
                                        Approve
                                    </button>
                                    <button
                                        className="btn btn-secondary"
                                        disabled={remove.isPending}
                                        onClick={() => remove.mutate(m.userId)}
                                    >
                                        Reject
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="text-sm font-semibold mb-2">Members</div>
                    {active.map((m) => (
                        <div
                            key={m.userId}
                            className="flex items-center gap-3 py-3 border-b border-gray-200 last:border-b-0"
                        >
                            <Avatar member={m} />
                            <span className="text-sm font-medium text-gray-700 flex-1">
                                {m.name}
                                {m.role === "owner" && <span className="ml-2 text-xs text-gray-500">owner</span>}
                            </span>
                            {isOwner && m.role !== "owner" && (
                                <button className="text-sm text-red-600 hover:underline" onClick={() => remove.mutate(m.userId)}>
                                    Remove
                                </button>
                            )}
                            {m.userId === user?.id && m.role !== "owner" && (
                                <button className="text-sm text-red-600 hover:underline" onClick={() => remove.mutate(m.userId)}>
                                    Leave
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
