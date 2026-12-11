import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { EmployeeSessionContext } from '../hooks/useEmployeeSession';
import {
  DEFAULT_INACTIVITY_THRESHOLD_MS,
  useInactivityMonitor,
} from '../hooks/useInactivityMonitor';
import {
  endWorkSessionRequest,
  getMyWorkSessionsRequest,
  pauseInactivityRequest,
  resumeInactivityRequest,
  sendActivityHeartbeatRequest,
  startWorkSessionRequest,
} from '../services/api';

const INITIAL_SESSION_STATE = {
  activeSession: null,
  onBreak: false,
  activeBreak: null,
  inactivityThresholdSeconds: DEFAULT_INACTIVITY_THRESHOLD_MS / 1000,
  recoveredSessions: [],
  todaySummary: {
    totalSessions: 0,
    completedSessions: 0,
    hasActiveSession: false,
    totalDurationSeconds: 0,
    totalInactivitySeconds: 0,
    totalBreakSeconds: 0,
  },
};

export function EmployeeSessionProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const isEmployee = Boolean(isAuthenticated && user?.role === 'employee');
  const userId = user?.id || '';

  const [sessionState, setSessionState] = useState(INITIAL_SESSION_STATE);
  const [liveWorkSeconds, setLiveWorkSeconds] = useState(0);
  const [isLoadingSession, setIsLoadingSession] = useState(isEmployee);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sessionError, setSessionError] = useState('');

  const configuredThresholdMs = (() => {
    const envMs = Number(import.meta.env.VITE_INACTIVITY_THRESHOLD_MS);
    if (Number.isFinite(envMs) && envMs >= 1000) {
      return envMs;
    }
    return (sessionState.inactivityThresholdSeconds || 300) * 1000;
  })();

  const applyBackendPayload = useCallback((data = {}) => {
    setSessionState({
      activeSession: data.activeSession || null,
      onBreak: Boolean(data.onBreak),
      activeBreak: data.activeBreak || null,
      inactivityThresholdSeconds: data.inactivityThresholdSeconds || 300,
      recoveredSessions: Array.isArray(data.recoveredSessions) ? data.recoveredSessions : [],
      todaySummary: data.todaySummary || INITIAL_SESSION_STATE.todaySummary,
    });
    setLiveWorkSeconds(data.activeSession?.activeWorkSeconds ?? 0);
  }, []);

  const fetchSessionState = useCallback(async () => {
    if (!isEmployee) return;
    try {
      const response = await getMyWorkSessionsRequest();
      applyBackendPayload(response.data || {});
      setSessionError('');
    } catch (err) {
      setSessionError(err.response?.data?.message || 'Unable to load work session status.');
    } finally {
      setIsLoadingSession(false);
    }
  }, [isEmployee, applyBackendPayload]);

  useEffect(() => {
    if (!isEmployee || !userId) {
      return undefined;
    }

    let ignore = false;

    async function loadInitialSession() {
      try {
        const response = await getMyWorkSessionsRequest();
        if (ignore) return;
        applyBackendPayload(response.data || {});
        setSessionError('');
      } catch (err) {
        if (!ignore) {
          setSessionError(err.response?.data?.message || 'Unable to load work session status.');
        }
      } finally {
        if (!ignore) {
          setIsLoadingSession(false);
        }
      }
    }

    loadInitialSession();
    return () => {
      ignore = true;
    };
  }, [isEmployee, userId, applyBackendPayload]);

  const activeSession = isEmployee ? sessionState.activeSession : null;
  const isSessionOpen = Boolean(activeSession);
  const isPaused = activeSession?.status === 'paused';
  const isOnBreak = isEmployee ? sessionState.onBreak : false;
  const isCountingWork = Boolean(isSessionOpen && activeSession?.status === 'active' && !isOnBreak);

  // Tick local display timer only when backend confirms session is active and not on break/paused.
  useEffect(() => {
    if (!isCountingWork) {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      setLiveWorkSeconds((prev) => prev + 1);
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [isCountingWork]);

  // Periodically resync with backend so active breaks, recovered sessions, and durations stay accurate.
  useEffect(() => {
    if (!isEmployee || !isSessionOpen) {
      return undefined;
    }

    const syncId = window.setInterval(() => {
      fetchSessionState();
    }, 30000);

    return () => window.clearInterval(syncId);
  }, [isEmployee, isSessionOpen, fetchSessionState]);

  const handlePauseForInactivity = useCallback(async () => {
    try {
      await pauseInactivityRequest();
      await fetchSessionState();
    } catch (err) {
      if (err.response?.status !== 409) {
        setSessionError(err.response?.data?.message || 'Failed to pause session for inactivity.');
      } else {
        await fetchSessionState();
      }
    }
  }, [fetchSessionState]);

  const handleResumeFromInactivity = useCallback(async () => {
    try {
      await resumeInactivityRequest();
      await fetchSessionState();
    } catch (err) {
      setSessionError(err.response?.data?.message || 'Failed to resume work session.');
    }
  }, [fetchSessionState]);

  const handleHeartbeat = useCallback(async () => {
    await sendActivityHeartbeatRequest();
  }, []);

  // Mounted once at the shared authenticated Employee provider level so navigation never interrupts or duplicates monitoring.
  useInactivityMonitor({
    enabled: isEmployee && isSessionOpen,
    isPaused,
    isOnBreak,
    thresholdMs: configuredThresholdMs,
    onPause: handlePauseForInactivity,
    onResume: handleResumeFromInactivity,
    onHeartbeat: handleHeartbeat,
  });

  const startSession = useCallback(async () => {
    if (!isEmployee || isSubmitting) return;
    setIsSubmitting(true);
    setSessionError('');
    try {
      await startWorkSessionRequest();
      await fetchSessionState();
    } catch (err) {
      setSessionError(err.response?.data?.message || 'Unable to start work session.');
    } finally {
      setIsSubmitting(false);
    }
  }, [isEmployee, isSubmitting, fetchSessionState]);

  const endSession = useCallback(async () => {
    if (!isEmployee || isSubmitting) return;
    setIsSubmitting(true);
    setSessionError('');
    try {
      await endWorkSessionRequest();
      await fetchSessionState();
    } catch (err) {
      setSessionError(err.response?.data?.message || 'Unable to end work session.');
    } finally {
      setIsSubmitting(false);
    }
  }, [isEmployee, isSubmitting, fetchSessionState]);

  return (
    <EmployeeSessionContext.Provider
      value={{
        sessionState: isEmployee ? sessionState : INITIAL_SESSION_STATE,
        liveWorkSeconds: isEmployee ? liveWorkSeconds : 0,
        configuredThresholdMs,
        isLoadingSession: isEmployee ? isLoadingSession : false,
        isSubmitting,
        error: isEmployee ? sessionError : '',
        fetchSessionState,
        startSession,
        endSession,
      }}
    >
      {children}
    </EmployeeSessionContext.Provider>
  );
}
