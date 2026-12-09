const CustomChannelPreview = ({ channel, setActiveChannel, activeChannel }) => {
    const isActive = activeChannel && activeChannel.id === channel.id;
    const unreadCount = channel.countUnread();

    return (
        <button
            onClick={() => setActiveChannel(channel)}
            className={`squad-preview ${isActive ? "squad-preview--active" : ""}`}
            aria-current={isActive ? "true" : undefined}
        >
            <span className="squad-preview__name">{channel.data.name ?? channel.data.id}</span>
            {unreadCount > 0 && <span className="unread-badge">{unreadCount}</span>}
        </button>
    );
};
export default CustomChannelPreview;
