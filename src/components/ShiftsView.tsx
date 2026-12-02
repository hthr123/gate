import { useState } from 'react';
import { CalendarClock, CheckCircle2, Play } from 'lucide-react';
import { ShiftAssignment, ShiftStatus } from '../types';

interface ShiftsViewProps {
  siteName: string;
  shifts: ShiftAssignment[];
  onSaveShiftSchedule: (shift: ShiftAssignment) => Promise<void>;
  onUpdateShiftStatus: (shiftId: string, nextStatus: ShiftStatus) => void;
}

export function ShiftsView({
  siteName,
  shifts,
  onUpdateShiftStatus,
  onSaveShiftSchedule,
}: ShiftsViewProps) {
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
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
          24-Hour Shift Schedule · {siteName}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Manage post coverage across Night, Morning, and Swing rotations
        </p>
      </div>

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
                              {row.status === 'SCHEDULED' && <ShiftScheduleEditor shift={row} onSave={onSaveShiftSchedule} />}
                              {row.status !== 'SCHEDULED' && row.startsAt && <div>{new Date(row.startsAt).toLocaleString()}</div>}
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
                              {row.status === 'ACTIVE' && !row.clockedInAt && (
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
                              {row.status === 'COMPLETED' && !row.clockedInAt && (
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

function localInputValue(iso?: string) {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function ShiftScheduleEditor({ shift, onSave }: {
  shift: ShiftAssignment;
  onSave: (shift: ShiftAssignment) => Promise<void>;
}) {
  const [start, setStart] = useState(localInputValue(shift.startsAt));
  const [end, setEnd] = useState(localInputValue(shift.endsAt));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer underline">
        {shift.startsAt ? new Date(shift.startsAt).toLocaleString() : 'Set roster dates'}
      </summary>
      <form className="grid gap-2 py-2" onSubmit={async event => {
        event.preventDefault();
        setMessage('');
        const startsAt = new Date(start);
        const endsAt = new Date(end);
        if (!start || !end || !(endsAt > startsAt)) {
          setMessage('Enter a start and a later end.');
          return;
        }
        setSaving(true);
        try {
          await onSave({ ...shift, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() });
          setMessage('Roster dates saved.');
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Unable to save roster dates.');
        } finally {
          setSaving(false);
        }
      }}>
        <label>Start (local time) <input required type="datetime-local" value={start} onChange={event => setStart(event.target.value)} /></label>
        <label>End (local time) <input required type="datetime-local" value={end} onChange={event => setEnd(event.target.value)} /></label>
        <button type="submit" className="justify-self-start underline" disabled={saving}>Save dates</button>
        {message && <span role="status">{message}</span>}
      </form>
    </details>
  );
}
