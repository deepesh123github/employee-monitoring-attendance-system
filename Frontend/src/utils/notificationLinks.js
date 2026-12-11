export function getNotificationTargetRoute(notification, userRole) {
  if (!notification || !notification.relatedEntityType || !notification.relatedEntityId) {
    return null;
  }

  switch (notification.relatedEntityType) {
    case 'Task':
      return userRole === 'admin' ? '/admin/tasks' : '/employee/tasks';
    case 'WorkLog':
      return userRole === 'admin' ? '/admin/work-logs' : '/employee/work-logs';
    case 'LeaveRequest':
      return userRole === 'admin' ? '/admin/leaves' : '/employee/leaves';
    default:
      return null;
  }
}

export function formatNotificationTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
