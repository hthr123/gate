import { useState } from 'react';
import {
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  ImageDown,
  MessageCircle,
  Play,
} from 'lucide-react';
import { Guard, ShiftAssignment, ShiftStatus, WeeklyRosterEntry } from '../types';
import {
  buildRosterMessage,
  buildWhatsAppShareUrl,
  PatrolRouteOption,
  renderRosterImage,
  shareOrDownloadRosterImage,
} from '../utils/rosterExport';

interface ShiftsViewProps {
  siteName: string;
  shifts: ShiftAssignment[];
  guards: Guard[];
  routes: PatrolRouteOption[];
  onUpdateShiftStatus: (shiftId: string, nextStatus: ShiftStatus) => void;
  /** Today's Weekly Roster entries that don't have a matching live
   * shift yet — offered as one-click "create from plan" items so the
   * operator doesn't have to re-enter what was already planned. */
  unscheduledPlanEntries: WeeklyRosterEntry[];
  onCreateShiftFromPlan: (entry: WeeklyRosterEntry) => void;
}

export function ShiftsView({
  siteName,
  shifts,
  guards,
  routes,
  onUpdateShiftStatus,
  unscheduledPlanEntries,
  onCreateShiftFromPlan,
}: ShiftsViewProps) {
  const [imageShareNote, setImageShareNote] = useState<string | null>(null);

  const handleShareToWhatsApp = () => {
    const message = buildRosterMessage(siteName, shifts, guards, routes);
    window.open(buildWhatsAppShareUrl(message), '_blank', 'noopener,noreferrer');
  };

  const handleShareImage = async () => {
    const canvas = renderRosterImage(siteName, shifts, guards, routes);
    const safeSiteName = siteName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `watchpost-roster-${safeSiteName}-${dateStamp}.png`;

    setImageShareNote(null);
    try {
      const result = await shareOrDownloadRosterImage(
        canvas,
        filename,
        `Watchpost Roster — ${siteName}`
      );
      if (result === 'downloaded') {
        setImageShareNote(
          'Saved to your Downloads folder — attach it in WhatsApp yourself (your browser/device doesn\'t support sharing a file directly).'
        );
      } else if (result === 'shared') {
        setImageShareNote(null);
      }
    } catch {
      setImageShareNote('Could not generate the roster image. Try again.');
    }
  };

  const shiftGroups: ('Night' | 'Morning' | 'Swing')[] = [
    'Night',
    'Morning',
    'Swing',
  ];

  const statusMeta = (status: ShiftStatus) => {
    switch (status) {
      case 'ACTIVE':
        return {
          label: 'On Shift',
          textClass: 'text-emerald-700 dark:text-emerald-400',
          dotClass: 'bg-emerald-600 dark:bg-emerald-400',
        };
      case 'SCHEDULED':
        return {
          label: 'Scheduled',
          textClass: 'text-blue-700 dark:text-blue-400',
          dotClass: 'bg-blue-600 dark:bg-blue-400',
        };
      case 'COMPLETED':
        return {
          label: 'Completed',
          textClass: 'text-slate-500 dark:text-slate-400',
          dotClass: 'bg-slate-400 dark:bg-slate-600',
        };
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            24-Hour Shift Schedule · {siteName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage post coverage across Night, Morning, and Swing rotations
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShareImage}
              disabled={shifts.length === 0}
              title="Shares the roster image via your device's Share sheet (WhatsApp included, on supported devices); falls back to a download otherwise"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-slate-700 text-white hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>Share Image</span>
            </button>
            <button
              type="button"
              onClick={handleShareToWhatsApp}
              disabled={shifts.length === 0}
              title="Opens WhatsApp with the roster and routes pre-filled — pick the site group and tap send"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Share Roster to WhatsApp</span>
            </button>
          </div>
          {imageShareNote && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400 max-w-xs text-right">
              {imageShareNote}
            </p>
          )}
        </div>
      </div>

      {unscheduledPlanEntries.length > 0 && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/20 px-4 py-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800 dark:text-blue-300">
            <CalendarRange className="h-3.5 w-3.5" />
            <span>Planned for today, not yet on this schedule</span>
          </div>
          <ul className="space-y-1.5">
            {unscheduledPlanEntries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-3 text-xs"
              >
                <span className="text-slate-700 dark:text-slate-300">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {entry.callsign} {entry.guardName}
                  </span>{' '}
                  — {entry.shiftName} · {entry.post}
                </span>
                <button
                  type="button"
                  onClick={() => onCreateShiftFromPlan(entry)}
                  className="shrink-0 px-2.5 py-1 rounded-md text-[11px] font-medium bg-blue-600 text-white hover:bg-blue-700"
                >
                  Add to Schedule
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-5">
        {shiftGroups.map((group) => {
          const rows = shifts.filter((s) => s.shiftName === group);
          return (
            <section
              key={group}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {group} Rotation
                  </h3>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {group === 'Night'
                      ? '22:00–06:00'
                      : group === 'Morning'
                      ? '06:00–14:00'
                      : '14:00–22:00'}
                  </span>
                </div>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {rows.length} posts
                </span>
              </div>

              {rows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4">Assigned Guard</th>
                        <th className="py-2.5 px-4">Post</th>
                        <th className="py-2.5 px-4">Window</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {rows.map((row) => {
                        const meta = statusMeta(row.status);
                        return (
                          <tr
                            key={row.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                                {row.callsign}
                              </span>
                              {row.guardName}
                            </td>
                            <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {row.post}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {row.window}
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
                            <td className="py-3 px-4 text-right">
                              {row.status === 'SCHEDULED' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateShiftStatus(row.id, 'ACTIVE')
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                                >
                                  <Play className="h-3 w-3" />
                                  <span>Clock In</span>
                                </button>
                              )}
                              {row.status === 'ACTIVE' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateShiftStatus(row.id, 'COMPLETED')
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Complete Shift</span>
                                </button>
                              )}
                              {row.status === 'COMPLETED' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateShiftStatus(row.id, 'SCHEDULED')
                                  }
                                  className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 whitespace-nowrap"
                                >
                                  Re-queue
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-6 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No posts scheduled for this rotation.
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
