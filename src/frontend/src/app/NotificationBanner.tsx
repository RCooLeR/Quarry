import type { NotificationAction, OperationNotification } from "../state/notificationState";

interface Props {
  notification: OperationNotification;
  onCopyDetails: () => void;
  onAction: (action: NotificationAction) => unknown;
}

export default function NotificationBanner({ notification, onCopyDetails, onAction }: Props) {
  return (
    <section
      className={`q-notification q-notification-${notification.severity}`}
      role={notification.severity === "error" || notification.severity === "warning" ? "alert" : "status"}
      aria-live={notification.severity === "error" || notification.severity === "warning" ? "assertive" : "polite"}
      aria-atomic="true"
      aria-label={`${notification.operation} ${notification.severity} notification`}
    >
      <div className="q-notification-body">
        <div className="q-notification-context">
          <strong>{notification.operation}</strong>
          {notification.path && <span title={notification.path}>{notification.path}</span>}
        </div>
        <div className="q-notification-message">{notification.message}</div>
        {notification.details && (
          <details className="q-notification-details">
            <summary>Details</summary>
            <pre>{notification.details}</pre>
          </details>
        )}
      </div>
      <div className="q-notification-actions">
        <button type="button" className="q-btn" onClick={onCopyDetails}>
          Copy details
        </button>
        {notification.dismissible && (
          <button
            type="button"
            className="q-btn"
            onClick={() => onAction({
              type: "dismiss",
              operationId: notification.operationId,
              sequence: notification.sequence,
            })}
          >
            Dismiss
          </button>
        )}
      </div>
    </section>
  );
}
