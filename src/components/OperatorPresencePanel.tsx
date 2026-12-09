import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';

const POLL_INTERVAL_MS = 30 * 1000;

interface PresenceEntry {
  assignmentId: number;
  userUid: string;
  email: string;
  displayName: string | null;
  role: 'guard' | 'site_supervisor' | 'gatehouse_operator';
  lastHeartbeatAt: string | null;
  isStale: boolean;
}

const roleLabels: Record<PresenceEntry['role'], string> = {
  guard: 'Guard',
  site_supervisor: 'Supervisor',
  gatehouse_operator: 'Gatehouse operator',
};

/** Plays three short beeps via the Web Audio API - no audio file to bundle or
 * fetch, and it works the moment the tab has had any user interaction
 * (required by browsers before audio can play). */
function playInactivityBeeps() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const beepAt = (startTime: number) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'square';
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.3, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.25);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + 0.3);
    };
    const now = ctx.currentTime;
    beepAt(now);
    beepAt(now + 0.4);
    beepAt(now + 0.8);
    window.setTimeout(() => void ctx.close(), 1500);
  } catch {
    // Audio is a nice-to-have on top of the visible banner; never let it
    // throw and break the rest of the dashboard.
  }
}

interface Props {
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  base: string;
}

/**
 * Supervisor-facing panel: polls which assigned guards/operators at this site
 * have gone quiet past the inactivity threshold and raises an audible +
 * visual alert the moment someone crosses it. This is the only mechanism in
 * the app that can catch an operator who has stopped responding - stopped
 * patrolling, locked their device, or fallen asleep - during a stretch with
 * no visitors, vehicles or checkpoints due to otherwise surface it.
 */
export function OperatorPresencePanel({ authedFetch, base }: Props) {
  const [staleEntries, setStaleEntries] = useState<PresenceEntry[]>([]);
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  const previouslyStaleRef = useRef<Set<number>>(new Set());

  const poll = useCallback(async () => {
    try {
      const res = await authedFetch(`${base}/presence`);
      if (!res.ok) return;
      const data = (await res.json()) as { presence?: PresenceEntry[] };
      const presence = data.presence ?? [];
      const nowStale = presence.filter((entry) => entry.isStale);
      const nowStaleIds = new Set(nowStale.map((entry) => entry.assignmentId));

      const newlyStale = nowStale.filter((entry) => !previouslyStaleRef.current.has(entry.assignmentId));
      if (newlyStale.length > 0) {
        playInactivityBeeps();
        setDismissed((current) => {
          const next = new Set(current);
          newlyStale.forEach((entry) => next.delete(entry.assignmentId));
          return next;
        });
      }

      previouslyStaleRef.current = nowStaleIds;
      setStaleEntries(nowStale);
    } catch {
      // Transient network failure - the next poll tries again.
    }
  }, [authedFetch, base]);

  useEffect(() => {
    void poll();
    const intervalId = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [poll]);

  const visible = staleEntries.filter((entry) => !dismissed.has(entry.assignmentId));
  if (visible.length === 0) return null;

  return (
    <div className="rounded-2xl border border-red-300 bg-red-50 p-4 shadow-sm dark:border-red-900 dark:bg-red-950/40">
      <div className="flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
        <BellRing className="h-4 w-4" />
        No activity detected
      </div>
      <ul className="mt-2 space-y-2">
        {visible.map((entry) => (
          <li key={entry.assignmentId} className="flex items-center justify-between gap-3 rounded-lg bg-white/70 px-3 py-2 text-sm dark:bg-slate-900/40">
            <span className="text-red-900 dark:text-red-200">
              <strong>{entry.displayName || entry.email}</strong> ({roleLabels[entry.role]}) -{' '}
              {entry.lastHeartbeatAt
                ? `last seen ${new Date(entry.lastHeartbeatAt).toLocaleTimeString()}`
                : 'never checked in this shift'}
            </span>
            <button
              type="button"
              onClick={() => setDismissed((current) => new Set(current).add(entry.assignmentId))}
              className="rounded-lg p-1 text-red-700 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/60"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
