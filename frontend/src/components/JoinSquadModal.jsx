import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { AlertCircleIcon, XIcon } from "lucide-react";
import { joinSquad, getApiErrorMessage } from "../../lib/api";

const JoinSquadModal = ({ onClose }) => {
    const [inviteCode, setInviteCode] = useState("");
    const [error, setError] = useState("");

    const mutation = useMutation({
        mutationFn: joinSquad,
        onSuccess: (data) => {
            // Joining only creates a REQUEST; the owner must approve before the squad appears.
            toast.success(`Request sent to "${data.squadTitle}". The owner needs to approve it.`);
            onClose();
        },
        onError: (err) => setError(getApiErrorMessage(err, "Could not send the request")),
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        setError("");
        mutation.mutate(inviteCode.trim());
    };

    return (
        <div className="create-channel-modal-overlay">
            <div className="create-channel-modal">
                <div className="create-channel-modal__header">
                    <h2>join a squad</h2>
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
                        <label htmlFor="invite-code">invite code</label>
                        <input
                            id="invite-code"
                            className="form-input"
                            value={inviteCode}
                            onChange={(e) => setInviteCode(e.target.value)}
                            placeholder="Paste the code the squad owner shared"
                            autoFocus
                            autoComplete="off"
                        />
                    </div>

                    <div className="create-channel-modal__actions">
                        <button type="button" onClick={onClose} className="btn btn-secondary">
                            cancel
                        </button>
                        <button
                            type="submit"
                            disabled={inviteCode.trim().length !== 32 || mutation.isPending}
                            className="btn btn-primary"
                        >
                            {mutation.isPending ? "sending..." : "request to join"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default JoinSquadModal;
