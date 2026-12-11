const STATUS_META = {
  connected: {
    label: 'Live Updates Connected',
    className: 'live-indicator live-indicator-connected',
  },
  connecting: {
    label: 'Connecting Live Updates...',
    className: 'live-indicator live-indicator-reconnecting',
  },
  reconnecting: {
    label: 'Reconnecting Live Updates...',
    className: 'live-indicator live-indicator-reconnecting',
  },
  disconnected: {
    label: 'Live Updates Disconnected (Polling Fallback)',
    className: 'live-indicator live-indicator-offline',
  },
  error: {
    label: 'Live Connection Unavailable (Polling Fallback)',
    className: 'live-indicator live-indicator-offline',
  },
};

function RealtimeStatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.disconnected;
  return (
    <span className={meta.className} role="status" aria-live="polite">
      <span className="live-dot" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export default RealtimeStatusBadge;
