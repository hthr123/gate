import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Loader2, RefreshCw } from 'lucide-react';

interface PerformanceEntry {
  assignmentId: number;
  userUid: string;
  email: string;
  displayName: string | null;
  role: 'guard' | 'site_supervisor' | 'gatehouse_operator';
  activityCounts: Record<string, number>;
  attendance: {
    shiftsScheduled: number;
    shiftsWorked: number;
    noShows: number;
    lateArrivals: number;
    totalLateMinutes: number;
  } | null;
  presence: { lastHeartbeatAt: string | null; isStale: boolean };
}

const roleLabels: Record<PerformanceEntry['role'], string> = {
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

interface Props {
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  base: string;
}

/**
 * Supervisor-facing performance summary for every guard/supervisor/gatehouse
 * operator assigned to this site: throughput from the activity log,
 * attendance/punctuality from roster shifts (guards only - operators have no
 * roster system yet), and current live presence. The inactivity figure here
 * is a snapshot, not a historical tally: only the latest heartbeat is kept,
 * so past-but-since-cleared inactivity isn't counted for a date range.
 */
export function OperatorPerformanceView({ authedFetch, base }: Props) {
  const [since, setSince] = useState(() => toDateInputValue(new Date(Date.now() - 7 * 86_400_000)));
  const [until, setUntil] = useState(() => toDateInputValue(new Date(Date.now() + 86_400_000)));
  const [entries, setEntries] = useState<PerformanceEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        since: new Date(since).toISOString(),
        until: new Date(until).toISOString(),
      });
      const res = await authedFetch(`${base}/operator-performance?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Unable to load operator performance.');
      }
      const data = await res.json();
      setEntries(data.summary ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load operator performance.');
    } finally {
      setLoading(false);
    }
  }, [authedFetch, base, since, until]);

  useEffect(() => {
    void load();
  }, [load]);

  const activityTypesPresent = useMemo(() => {
    const types = new Set<string>();
    entries.forEach((entry) => Object.keys(entry.activityCounts).forEach((type) => types.add(type)));
    return Array.from(types).sort();
  }, [entries]);

  return (
    <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
          <BarChart3 className="h-4 w-4" /> Operator performance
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
          <button type="button" onClick={() => void load()} disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:opacity-50 dark:border-slate-700">
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </button>
        </div>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

      {!error && entries.length === 0 && !loading && (
        <p className="mt-3 text-sm text-slate-500">No one is assigned to this site, or nothing happened in this range.</p>
      )}

      {entries.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-4">Operator</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Throughput</th>
                <th className="py-2 pr-4">Attendance</th>
                <th className="py-2 pr-4">Presence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {entries.map((entry) => (
                <tr key={entry.assignmentId}>
                  <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100">
                    {entry.displayName || entry.email}
                  </td>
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
                    {entry.presence.isStale
                      ? <span className="rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-800 dark:bg-red-950/50 dark:text-red-300">Inactive now</span>
                      : <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">Active</span>}
                    {entry.presence.lastHeartbeatAt && (
                      <span className="ml-2 text-xs text-slate-400">
                        last seen {new Date(entry.presence.lastHeartbeatAt).toLocaleTimeString()}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
