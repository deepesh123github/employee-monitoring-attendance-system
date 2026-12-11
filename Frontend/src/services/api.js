import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';
const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function getAttachmentFullUrl(relativeUrl) {
  if (!relativeUrl) return '';
  if (/^https?:\/\//i.test(relativeUrl)) return relativeUrl;
  return `${API_ORIGIN}${relativeUrl}`;
}

export function loginRequest(credentials) {
  return api.post('/auth/login', credentials);
}

export function logoutRequest() {
  return api.post('/auth/logout');
}

export function getCurrentUserRequest() {
  return api.get('/auth/me');
}

export function getEmployeesRequest(params = {}) {
  return api.get('/employees', { params });
}

export function createEmployeeRequest(payload) {
  return api.post('/employees', payload);
}

export function updateEmployeeRequest(id, payload) {
  return api.put(`/employees/${id}`, payload);
}

export function updateEmployeeStatusRequest(id, isActive) {
  return api.patch(`/employees/${id}/status`, { isActive });
}

export function resetEmployeePasswordRequest(id, password) {
  return api.patch(`/employees/${id}/reset-password`, { password });
}

export function getMyWorkSessionsRequest() {
  return api.get('/work-sessions/me');
}

export function startWorkSessionRequest() {
  return api.post('/work-sessions/start');
}

export function endWorkSessionRequest() {
  return api.post('/work-sessions/end');
}

export function sendActivityHeartbeatRequest() {
  return api.post('/work-sessions/activity');
}

export function pauseInactivityRequest() {
  return api.post('/work-sessions/inactivity/pause');
}

export function resumeInactivityRequest() {
  return api.post('/work-sessions/inactivity/resume');
}

export function getTasksRequest(params = {}) {
  return api.get('/tasks', { params });
}

export function createTaskRequest(formData) {
  return api.post('/tasks', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export function updateTaskRequest(id, formData) {
  return api.put(`/tasks/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export function getMyTasksRequest(params = {}) {
  return api.get('/tasks/me', { params });
}

export function updateMyTaskStatusRequest(id, status) {
  return api.patch(`/tasks/me/${id}/status`, { status });
}

export function getDashboardSummaryReportRequest(params = {}) {
  return api.get('/reports/dashboard-summary', { params });
}

export function getAttendanceReportRequest(params = {}) {
  return api.get('/reports/attendance', { params });
}

export function getWorkHoursReportRequest(params = {}) {
  return api.get('/reports/work-hours', { params });
}

export function getLeaveReportRequest(params = {}) {
  return api.get('/reports/leaves', { params });
}

export function getTaskReportRequest(params = {}) {
  return api.get('/reports/tasks', { params });
}

export function getDailySummaryReportRequest(params = {}) {
  return api.get('/reports/daily-summary', { params });
}

export function getBreakReportRequest(params = {}) {
  return api.get('/reports/breaks', { params });
}

export function getIdleTimeReportRequest(params = {}) {
  return api.get('/reports/idle-time', { params });
}

export function getMyTaskTimersRequest() {
  return api.get('/task-timers/me');
}

export function startTaskTimerRequest(taskId) {
  return api.post('/task-timers/start', { taskId });
}

export function pauseTaskTimerRequest() {
  return api.post('/task-timers/pause');
}

export function resumeTaskTimerRequest() {
  return api.post('/task-timers/resume');
}

export function stopTaskTimerRequest() {
  return api.post('/task-timers/stop');
}

export function getMyWorkLogsRequest(params = {}) {
  return api.get('/work-logs/me', { params });
}

export function createWorkLogRequest(payload) {
  return api.post('/work-logs', payload);
}

export function updateWorkLogRequest(id, payload) {
  return api.put(`/work-logs/me/${id}`, payload);
}

export function getAllWorkLogsRequest(params = {}) {
  return api.get('/work-logs', { params });
}

export function getAllTaskTimersRequest(params = {}) {
  return api.get('/task-timers', { params });
}

export function getLiveStatusReportRequest() {
  return api.get('/reports/live-status');
}

export function getMyNotificationsRequest(params = {}) {
  return api.get('/notifications', { params });
}

export function getUnreadNotificationCountRequest() {
  return api.get('/notifications/unread-count');
}

export function markNotificationReadRequest(id) {
  return api.patch(`/notifications/${id}/read`);
}

export function markAllNotificationsReadRequest() {
  return api.patch('/notifications/read-all');
}

export function getBreakTypesRequest(params = {}) {
  return api.get('/break-types', { params });
}

export function getActiveBreakTypesRequest() {
  return api.get('/break-types/active');
}

export function createBreakTypeRequest(payload) {
  return api.post('/break-types', payload);
}

export function updateBreakTypeRequest(id, payload) {
  return api.put(`/break-types/${id}`, payload);
}

export function updateBreakTypeStatusRequest(id, isActive) {
  return api.patch(`/break-types/${id}/status`, { isActive });
}

export function getMyBreaksRequest(params = {}) {
  return api.get('/breaks/me', { params });
}

export function startBreakRequest(breakTypeId) {
  return api.post('/breaks/start', { breakTypeId });
}

export function endBreakRequest() {
  return api.post('/breaks/end');
}

export function submitLeaveRequest(payload) {
  return api.post('/leaves', payload);
}

export function getMyLeavesRequest(params = {}) {
  return api.get('/leaves/me', { params });
}

export function getAllLeavesRequest(params = {}) {
  return api.get('/leaves', { params });
}

export function approveLeaveRequest(id, adminRemark = '') {
  return api.patch(`/leaves/${id}/approve`, { adminRemark });
}

export function rejectLeaveRequest(id, adminRemark = '') {
  return api.patch(`/leaves/${id}/reject`, { adminRemark });
}

export function adminMarkLeaveRequest(payload) {
  return api.post('/leaves/admin', payload);
}

export function getHolidaysRequest(params = {}) {
  return api.get('/holidays', { params });
}

export function getActiveHolidaysRequest() {
  return api.get('/holidays/active');
}

export function createHolidayRequest(payload) {
  return api.post('/holidays', payload);
}

export function updateHolidayRequest(id, payload) {
  return api.put(`/holidays/${id}`, payload);
}

export function updateHolidayStatusRequest(id, isActive) {
  return api.patch(`/holidays/${id}/status`, { isActive });
}

export function getMyAttendanceRequest(params = {}) {
  return api.get('/work-sessions/attendance/me', { params });
}

export default api;
