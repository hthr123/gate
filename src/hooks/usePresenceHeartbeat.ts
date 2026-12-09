import { useEffect, useRef } from 'react';

/** How often an assigned portal pings the server to say "I'm still here".
 * Kept well under the server's inactivity threshold so a couple of missed
 * beats from a flaky connection don't falsely flag someone as asleep. */
const HEARTBEAT_INTERVAL_MS = 90 * 1000;

/**
 * Sends a lightweight presence heartbeat for an assigned guard/supervisor/
 * gatehouse-operator portal while the tab is open and visible. This is the
 * only signal a supervisor's live view has for "is this person still at
 * their post" during a stretch with no visitors, vehicles or checkpoints due
 * - everything else in the app only records an *action*, not presence.
 *
 * Heartbeats pause when the tab is hidden/minimised rather than firing in
 * the background, so the signal reflects someone actually watching their
 * post, not just a laptop left open and locked.
 */
export function usePresenceHeartbeat(
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>,
  base: string
) {
  const authedFetchRef = useRef(authedFetch);
  authedFetchRef.current = authedFetch;

  useEffect(() => {
    let cancelled = false;
    const send = () => {
      if (document.visibilityState !== 'visible') return;
      authedFetchRef.current(`${base}/presence/heartbeat`, { method: 'POST' }).catch(() => {
        // Best-effort: a missed heartbeat just means this tick doesn't land;
        // the next one in HEARTBEAT_INTERVAL_MS will try again.
      });
    };

    send();
    const intervalId = window.setInterval(() => {
      if (!cancelled) send();
    }, HEARTBEAT_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') send();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [base]);
}
