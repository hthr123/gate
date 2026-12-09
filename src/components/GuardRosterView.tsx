import { useState } from 'react';
import { Radio, Search, ShieldAlert } from 'lucide-react';
import { Guard, GuardStatus } from '../types';
import { formatDuration, getGuardStatusMeta } from '../utils/formatters';
import { GuardAvatar } from './GuardAvatar';

interface PatrolRouteOption {
  id: string;
  name: string;
}

interface GuardRosterViewProps {
  siteName: string;
  guards: Guard[];
  routes: PatrolRouteOption[];
  onVerifyCheckIn: (guardId: string) => void;
  onToggleAlert: (guardId: string) => void;
  onAssignRoute: (guardId: string, routeId: string | null) => void;
  onUpdateCardUid: (guardId: string, cardUid: string) => void;
  onInspectOnMap: (guardId: string) => void;
}

type StatusFilter = 'ALL' | GuardStatus;

export function GuardRosterView({
  siteName,
  guards,
  routes,
  onVerifyCheckIn,
  onToggleAlert,
  onAssignRoute,
  onUpdateCardUid,
  onInspectOnMap,
}: GuardRosterViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const filtered = guards.filter((g) => {
    const matchesStatus =
      statusFilter === 'ALL' || g.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesQuery =
      q === '' ||
      g.name.toLowerCase().includes(q) ||
      g.callsign.toLowerCase().includes(q) ||
      g.badgeId.toLowerCase().includes(q) ||
      g.post.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const filterTabs: { id: StatusFilter; label: string }[] = [
    { id: 'ALL', label: 'All Units' },
    { id: GuardStatus.ON_PATROL, label: 'On Patrol' },
    { id: GuardStatus.STATIONARY, label: 'At Post' },
    { id: GuardStatus.OVERDUE_CHECKIN, label: 'Overdue' },
    { id: GuardStatus.ALERT, label: 'Alert' },
    { id: GuardStatus.OFF_DUTY, label: 'Off Duty' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Guard Roster · {siteName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Monitor active personnel, lone-worker check-in timers, and radio telemetry
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, callsign, badge, post..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit max-w-full overflow-x-auto">
        {filterTabs.map((tab) => {
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Roster Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-4">Officer</th>
                <th className="py-3 px-4">Post Assignment</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Patrol Route</th>
                <th className="py-3 px-4">Card UID</th>
                <th className="py-3 px-4 text-right">Check-In Timer</th>
                <th className="py-3 px-4 text-right">Battery</th>
                <th className="py-3 px-4 text-right">Radio</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filtered.map((guard) => {
                const meta = getGuardStatusMeta(guard.status);
                const remaining = Math.max(
                  0,
                  guard.checkInIntervalSec - guard.lastCheckInSecAgo
                );

                return (
                  <tr
                    key={guard.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <GuardAvatar
                          name={guard.name}
                          initials={guard.initials}
                          avatarUrl={guard.avatarUrl}
                          size="sm"
                        />
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {guard.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {guard.callsign} · {guard.badgeId}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {guard.post}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        Shift {guard.shiftWindow}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.textClass}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                          aria-hidden="true"
                        />
                        <span>{meta.label}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={guard.routeId ?? ''}
                        disabled={guard.status === GuardStatus.OFF_DUTY}
                        onChange={(e) =>
                          onAssignRoute(guard.id, e.target.value || null)
                        }
                        className="w-full max-w-[200px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-40 disabled:cursor-not-allowed focus:border-blue-600 focus:outline-none"
                      >
                        <option value="">No route assigned</option>
                        {routes.map((route) => (
                          <option key={route.id} value={route.id}>
                            {route.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="text"
                        defaultValue={guard.cardUid ?? ''}
                        placeholder="Not issued"
                        onBlur={(e) => {
                          const next = e.target.value.trim();
                          if (next !== (guard.cardUid ?? '')) {
                            onUpdateCardUid(guard.id, next);
                          }
                        }}
                        aria-label={`Tap card UID for ${guard.name}`}
                        className="w-28 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {guard.status === GuardStatus.OFF_DUTY
                        ? '—'
                        : formatDuration(remaining)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {guard.batteryPct}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {guard.radioDbm} dBm
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onInspectOnMap(guard.id)}
                          className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          Locate
                        </button>
                        <button
                          type="button"
                          disabled={guard.status === GuardStatus.OFF_DUTY}
                          onClick={() => onVerifyCheckIn(guard.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          <Radio className="h-3 w-3" />
                          <span>Check-In</span>
                        </button>
                        <button
                          type="button"
                          disabled={guard.status === GuardStatus.OFF_DUTY}
                          onClick={() => onToggleAlert(guard.id)}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40 disabled:cursor-not-allowed"
                          aria-label={
                            guard.status === GuardStatus.ALERT
                              ? `Clear wellness alert for ${guard.name}`
                              : `Flag wellness alert for ${guard.name}`
                          }
                          title={
                            guard.status === GuardStatus.ALERT
                              ? 'Clear Wellness Alert'
                              : 'Flag Wellness Alert'
                          }
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No guards match the current search or status filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
