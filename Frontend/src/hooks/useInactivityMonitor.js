import { useEffect, useRef } from 'react';

export const DEFAULT_INACTIVITY_THRESHOLD_MS = 5 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 60 * 1000;
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];

/**
 * Monitor browser interaction timestamps while an employee has an open WorkSession
 * (and is not currently on a break). Never inspects key values or typed content.
 */
export function useInactivityMonitor({
  enabled,
  isPaused,
  isOnBreak,
  thresholdMs = DEFAULT_INACTIVITY_THRESHOLD_MS,
  onPause,
  onResume,
  onHeartbeat,
}) {
  const lastActivityRef = useRef(0);
  const lastHeartbeatSentAtRef = useRef(0);
  const hasUnsyncedActivityRef = useRef(false);
  const inFlightActionRef = useRef(false);

  const callbacksRef = useRef({ onPause, onResume, onHeartbeat });
  const stateRef = useRef({ enabled, isPaused, isOnBreak, thresholdMs });

  useEffect(() => {
    callbacksRef.current = { onPause, onResume, onHeartbeat };
    stateRef.current = { enabled, isPaused, isOnBreak, thresholdMs };
  }, [enabled, isPaused, isOnBreak, thresholdMs, onPause, onResume, onHeartbeat]);

  useEffect(() => {
    if (!enabled || isOnBreak) {
      hasUnsyncedActivityRef.current = false;
      return undefined;
    }

    lastActivityRef.current = Date.now();
    lastHeartbeatSentAtRef.current = Date.now();

    async function triggerResume() {
      if (inFlightActionRef.current) {
        return;
      }
      inFlightActionRef.current = true;
      try {
        await callbacksRef.current.onResume?.();
        lastActivityRef.current = Date.now();
        lastHeartbeatSentAtRef.current = Date.now();
        hasUnsyncedActivityRef.current = false;
      } finally {
        inFlightActionRef.current = false;
      }
    }

    async function triggerPause() {
      if (inFlightActionRef.current) {
        return;
      }
      inFlightActionRef.current = true;
      try {
        await callbacksRef.current.onPause?.();
      } finally {
        inFlightActionRef.current = false;
      }
    }

    function handleUserActivity() {
      const current = stateRef.current;
      if (!current.enabled || current.isOnBreak) {
        return;
      }

      lastActivityRef.current = Date.now();
      hasUnsyncedActivityRef.current = true;

      if (current.isPaused) {
        triggerResume();
      }
    }

    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, handleUserActivity, { passive: true });
    }

    const intervalId = window.setInterval(async () => {
      const current = stateRef.current;
      if (!current.enabled || current.isOnBreak || inFlightActionRef.current) {
        return;
      }

      const now = Date.now();
      const idleDuration = now - lastActivityRef.current;

      if (!current.isPaused && idleDuration >= current.thresholdMs) {
        await triggerPause();
        return;
      }

      if (
        !current.isPaused &&
        hasUnsyncedActivityRef.current &&
        now - lastHeartbeatSentAtRef.current >= HEARTBEAT_INTERVAL_MS
      ) {
        hasUnsyncedActivityRef.current = false;
        lastHeartbeatSentAtRef.current = now;
        try {
          await callbacksRef.current.onHeartbeat?.();
        } catch {
          // Heartbeat errors are non-fatal; next check will resync.
        }
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, handleUserActivity);
      }
    };
  }, [enabled, isOnBreak]);
}
