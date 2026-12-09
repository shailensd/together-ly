import { XIcon } from "lucide-react";

function PinnedMessagesModal({ pinnedMessages, onClose }) {
    return (
        <div className="modal-overlay">
            <div className="modal">
                <div className="modal__header">
                    <h2>pinned messages</h2>
                    <button onClick={onClose} className="modal__close" aria-label="Close">
                        <XIcon className="size-4" />
                    </button>
                </div>

                <div className="modal__body">
                    {pinnedMessages.map((msg) => (
                        <div key={msg.id} className="flex items-start gap-3 py-3 border-b border-line last:border-b-0">
                            {msg.user?.image && (
                                <img src={msg.user.image} alt="" className="size-8 object-cover border border-line-strong" />
                            )}
                            <div className="min-w-0">
                                <div className="text-xs text-accent mb-1">{msg.user?.name ?? msg.user?.id}</div>
                                <div className="text-fg whitespace-pre-line break-words">{msg.text}</div>
                            </div>
                        </div>
                    ))}

                    {pinnedMessages.length === 0 && <div className="text-center text-muted py-8">no pinned messages</div>}
                </div>
            </div>
        </div>
    );
}

export default PinnedMessagesModal;
