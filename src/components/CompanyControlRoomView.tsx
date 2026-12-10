import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, BarChart3, Loader2, RefreshCw, X } from 'lucide-react';

const POLL_INTERVAL_MS = 30 * 1000;

interface CompanyPresenceEntry {
  assignmentId: number;
  siteId: string;
  siteName: string;
  userUid: string;
  email: string;
  displayName: string | null;
  role: 'guard' | 'site_supervisor' | 'gatehouse_operator';
  lastHeartbeatAt: string | null;
  isStale: boolean;
}

interface CompanyPerformanceEntry extends CompanyPresenceEntry {
  activityCounts: Record<string, number>;
  attendance: {
    shiftsScheduled: number;
    shiftsWorked: number;
    noShows: number;
    lateArrivals: number;
    totalLateMinutes: number;
  } | null;
}

const roleLabels: Record<CompanyPresenceEntry['role'], string> = {
  guard: 'Guard',
  site_supervisor: 'Supervisor',
  gatehouse_operator: 'Gatehouse operator',
};

const activityTypeLabels: Record<string, string> = {
  CHECKPOINT: 'Checkpoints verified',
  CHECKIN: 'Check-ins',
  INCIDENT: 'Incidents raised',
  DISPATCH: 'Dispatch actions',
  ALERT: 'Alerts handled',
  PASSDOWN: 'Handovers',
  VISITOR: 'Visitors processed',
  ARMORY: 'Armory actions',
};

function throughputTotal(counts: Record<string, number>): number {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

function toDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Plays three short beeps via the Web Audio API - same mechanism as the
 * per-site OperatorPresencePanel, so head office hears the identical alert
 * regardless of which screen is watching. */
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
    // Audio is a nice-to-have on top of the visible banner.
  }
}

interface Props {
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  companyId: string;
}

/**
 * The actual control room: every assigned guard/supervisor/gatehouse
 * operator across every site in the company, in one place. A per-site
 * supervisor's view only covers their own site, and a small site may have
 * nobody else assigned there to notice an inactivity flag at all - this is
 * for head office / operations roles watching the whole company at once.
 */
export function CompanyControlRoomView({ authFetch, companyId }: Props) {
  const [presence, setPresence] = useState<CompanyPresenceEntry[]>([]);
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());
  const previouslyStaleRef = useRef<Set<number>>(new Set());

  const [since, setSince] = useState(() => toDateInputValue(new Date(Date.now() - 7 * 86_400_000)));
  const [until, setUntil] = useState(() => toDateInputValue(new Date(Date.now() + 86_400_000)));
  const [performance, setPerformance] = useState<CompanyPerformanceEntry[]>([]);
  const [performanceLoading, setPerformanceLoading] = useState(false);
  const [performanceError, setPerformanceError] = useState('');

  const pollPresence = useCallback(async () => {
    try {
      const res = await authFetch(`/api/organisations/${companyId}/presence`);
      if (!res.ok) return;
      const data = (await res.json()) as { presence?: CompanyPresenceEntry[] };
      const list = data.presence ?? [];
      const nowStale = list.filter((entry) => entry.isStale);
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
      setPresence(list);
    } catch {
      // Transient network failure - the next poll tries again.
    }
  }, [authFetch, companyId]);

  useEffect(() => {
    void pollPresence();
    const intervalId = window.setInterval(() => void pollPresence(), POLL_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [pollPresence]);

  const loadPerformance = useCallback(async () => {
    setPerformanceLoading(true);
    setPerformanceError('');
    try {
      const params = new URLSearchParams({
        since: new Date(since).toISOString(),
        until: new Date(until).toISOString(),
      });
      const res = await authFetch(`/api/organisations/${companyId}/operator-performance?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Unable to load operator performance.');
      }
      const data = await res.json();
      setPerformance(data.summary ?? []);
    } catch (err) {
      setPerformanceError(err instanceof Error ? err.message : 'Unable to load operator performance.');
    } finally {
      setPerformanceLoading(false);
    }
  }, [authFetch, companyId, since, until]);

  useEffect(() => {
    void loadPerformance();
  }, [loadPerformance]);

  const staleEntries = presence.filter((entry) => entry.isStale && !dismissed.has(entry.assignmentId));
  const activityTypesPresent = Array.from(
    new Set(performance.flatMap((entry) => Object.keys(entry.activityCounts)))
  ).sort();

  return (
    <div className="space-y-5">
      {staleEntries.length > 0 && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-4 shadow-sm dark:border-red-900 dark:bg-red-950/40">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
            <BellRing className="h-4 w-4" />
            No activity detected
          </div>
          <ul className="mt-2 space-y-2">
            {staleEntries.map((entry) => (
              <li key={entry.assignmentId} className="flex items-center justify-between gap-3 rounded-lg bg-white/70 px-3 py-2 text-sm dark:bg-slate-900/40">
                <span className="text-red-900 dark:text-red-200">
                  <strong>{entry.displayName || entry.email}</strong> ({roleLabels[entry.role]}) at <strong>{entry.siteName}</strong> -{' '}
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
      )}

      <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
            <BarChart3 className="h-4 w-4" /> Operator performance - all sites
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-1">
              From
              <input type="date" value={since} onChange={(e) => setSince(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900" />
            </label>
            <label className="flex items-center gap-1">
              To
              <input type="date" value={until} onChange={(e) => setUntil(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900" />
            </label>
            <button type="button" onClick={() => void loadPerformance()} disabled={performanceLoading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:opacity-50 dark:border-slate-700">
              {performanceLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </button>
          </div>
        </div>

        {performanceError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">{performanceError}</p>}

        {!performanceError && performance.length === 0 && !performanceLoading && (
          <p className="mt-3 text-sm text-slate-500">No one is assigned to any site in this company, or nothing happened in this range.</p>
        )}

        {performance.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-4">Operator</th>
                  <th className="py-2 pr-4">Site</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">Throughput</th>
                  <th className="py-2 pr-4">Attendance</th>
                  <th className="py-2 pr-4">Presence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {performance.map((entry) => (
                  <tr key={entry.assignmentId}>
                    <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100">
                      {entry.displayName || entry.email}
                    </td>
                    <td className="py-2 pr-4 text-slate-600 dark:text-slate-300">{entry.siteName}</td>
                    <td className="py-2 pr-4 text-slate-600 dark:text-slate-300">{roleLabels[entry.role]}</td>
                    <td className="py-2 pr-4">
                      {throughputTotal(entry.activityCounts) === 0
                        ? <span className="text-slate-400">No activity</span>
                        : (
                          <span className="text-slate-700 dark:text-slate-300">
                            {activityTypesPresent
                              .filter((type) => entry.activityCounts[type])
                              .map((type) => `${activityTypeLabels[type] ?? type}: ${entry.activityCounts[type]}`)
                              .join(' · ')}
                          </span>
                        )}
                    </td>
                    <td className="py-2 pr-4 text-slate-700 dark:text-slate-300">
                      {entry.attendance
                        ? `${entry.attendance.shiftsWorked}/${entry.attendance.shiftsScheduled} worked` +
                          (entry.attendance.noShows ? ` · ${entry.attendance.noShows} no-show${entry.attendance.noShows > 1 ? 's' : ''}` : '') +
                          (entry.attendance.lateArrivals ? ` · ${entry.attendance.lateArrivals} late (${entry.attendance.totalLateMinutes}m total)` : '')
                        : <span className="text-slate-400">No roster for this role</span>}
                    </td>
                    <td className="py-2 pr-4">
                      {entry.isStale
                        ? <span className="rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-800 dark:bg-red-950/50 dark:text-red-300">Inactive now</span>
                        : <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">Active</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
