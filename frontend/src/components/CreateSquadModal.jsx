import { useState } from "react";
import { useSearchParams } from "react-router";
import { useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { AlertCircleIcon, XIcon } from "lucide-react";
import { createSquad, getApiErrorMessage } from "../../lib/api";

// The browser's datetime-local input wants "YYYY-MM-DDTHH:mm" in local time.
const toLocalInputValue = (date) => {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const CreateSquadModal = ({ onClose }) => {
    const [title, setTitle] = useState("");
    const [goal, setGoal] = useState("");
    const [deadline, setDeadline] = useState(() => toLocalInputValue(new Date(Date.now() + 48 * 3600 * 1000)));
    const [maxMembers, setMaxMembers] = useState(4);
    const [roles, setRoles] = useState("");
    const [error, setError] = useState("");
    const [, setSearchParams] = useSearchParams();

    const mutation = useMutation({
        mutationFn: createSquad,
        onSuccess: (squad) => {
            toast.success(`Squad "${squad.title}" created`);
            // The backend names the Stream channel "squad-<id>"; open it.
            setSearchParams({ channel: squad.streamChannelId });
            onClose();
        },
        onError: (err) => setError(getApiErrorMessage(err, "Could not create the squad")),
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        setError("");
        mutation.mutate({
            title,
            goal,
            // The input has no timezone; new Date() reads it as local time, toISOString() makes it unambiguous.
            deadline: new Date(deadline).toISOString(),
            maxMembers: Number(maxMembers),
            rolesNeeded: roles.split(",").map((r) => r.trim()).filter(Boolean),
            // visibility is left out on purpose: the server defaults to invite-only.
        });
    };

    return (
        <div className="create-channel-modal-overlay">
            <div className="create-channel-modal">
                <div className="create-channel-modal__header">
                    <h2>Start a squad</h2>
                    <button onClick={onClose} className="create-channel-modal__close">
                        <XIcon className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="create-channel-modal__form">
                    {error && (
                        <div className="form-error">
                            <AlertCircleIcon className="w-4 h-4" />
                            <span>{error}</span>
                        </div>
                    )}

                    <div className="form-group">
                        <label htmlFor="squad-title">Name</label>
                        <input
                            id="squad-title"
                            className="form-input"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="e.g. Hack Night team"
                            maxLength={80}
                            autoFocus
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="squad-goal">Goal</label>
                        <textarea
                            id="squad-goal"
                            className="form-textarea"
                            rows={3}
                            value={goal}
                            onChange={(e) => setGoal(e.target.value)}
                            placeholder="What will this squad ship?"
                            maxLength={500}
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="squad-deadline">Deadline</label>
                        <input
                            id="squad-deadline"
                            type="datetime-local"
                            className="form-input"
                            value={deadline}
                            min={toLocalInputValue(new Date())}
                            onChange={(e) => setDeadline(e.target.value)}
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="squad-size">Squad size (including you)</label>
                        <input
                            id="squad-size"
                            type="number"
                            className="form-input"
                            min={2}
                            max={6}
                            value={maxMembers}
                            onChange={(e) => setMaxMembers(e.target.value)}
                        />
                    </div>

                    <div className="form-group">
                        <label htmlFor="squad-roles">Roles needed (optional, comma separated)</label>
                        <input
                            id="squad-roles"
                            className="form-input"
                            value={roles}
                            onChange={(e) => setRoles(e.target.value)}
                            placeholder="designer, backend, pitch"
                        />
                        <div className="form-hint">Squads are invite-only. You will get an invite code to share.</div>
                    </div>

                    <div className="create-channel-modal__actions">
                        <button type="button" onClick={onClose} className="btn btn-secondary">
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={!title.trim() || !goal.trim() || !deadline || mutation.isPending}
                            className="btn btn-primary"
                        >
                            {mutation.isPending ? "Creating..." : "Create squad"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default CreateSquadModal;
