import { useState } from 'react';
import {
  CalendarRange,
  ImageDown,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { DAYS_OF_WEEK, DayOfWeek, Guard, SiteId, WeeklyRosterEntry } from '../types';
import {
  buildWeeklyRosterMessage,
  buildWhatsAppShareUrl,
  PatrolRouteOption,
  renderWeeklyRosterImage,
  shareOrDownloadRosterImage,
} from '../utils/rosterExport';

interface WeeklyRosterViewProps {
  siteId: SiteId;
  siteName: string;
  entries: WeeklyRosterEntry[];
  guards: Guard[];
  routes: PatrolRouteOption[];
  onUpsertEntry: (entry: WeeklyRosterEntry) => void;
  onDeleteEntry: (entryId: string) => void;
}

const SHIFT_NAMES: WeeklyRosterEntry['shiftName'][] = ['Morning', 'Swing', 'Night'];
const DAY_FULL_NAME: Record<DayOfWeek, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

type FormState = {
  dayOfWeek: DayOfWeek;
  shiftName: WeeklyRosterEntry['shiftName'];
  post: string;
  guardId: string;
  routeId: string | null;
};

export function WeeklyRosterView({
  siteId,
  siteName,
  entries,
  guards,
  routes,
  onUpsertEntry,
  onDeleteEntry,
}: WeeklyRosterViewProps) {
  const [activeDay, setActiveDay] = useState<DayOfWeek>('Mon');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [imageShareNote, setImageShareNote] = useState<string | null>(null);

  const routeNameById = new Map(routes.map((r) => [r.id, r.name]));
  const guardById = new Map(guards.map((g) => [g.id, g]));

  const dayEntries = entries.filter((e) => e.dayOfWeek === activeDay);

  const startAdd = () => {
    setEditingId(null);
    setForm({
      dayOfWeek: activeDay,
      shiftName: 'Night',
      post: '',
      guardId: guards[0]?.id ?? '',
      routeId: null,
    });
  };

  const startEdit = (entry: WeeklyRosterEntry) => {
    setEditingId(entry.id);
    setForm({
      dayOfWeek: entry.dayOfWeek,
      shiftName: entry.shiftName,
      post: entry.post,
      guardId: entry.guardId,
      routeId: entry.routeId,
    });
  };

  const cancelForm = () => {
    setEditingId(null);
    setForm(null);
  };

  const saveForm = () => {
    if (!form) return;
    const guard = guardById.get(form.guardId);
    if (!guard || !form.post.trim()) return;

    onUpsertEntry({
      id: editingId ?? `wr-${siteId}-${Date.now()}`,
      siteId,
      dayOfWeek: form.dayOfWeek,
      shiftName: form.shiftName,
      post: form.post.trim(),
      guardId: guard.id,
      guardName: guard.name,
      callsign: guard.callsign,
      routeId: form.routeId,
    });
    cancelForm();
  };

  const handleShareToWhatsApp = () => {
    const message = buildWeeklyRosterMessage(siteName, entries, guards, routes);
    window.open(buildWhatsAppShareUrl(message), '_blank', 'noopener,noreferrer');
  };

  const handleShareImage = async () => {
    const canvas = renderWeeklyRosterImage(siteName, entries, guards, routes);
    const safeSiteName = siteName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `watchpost-weekly-roster-${safeSiteName}-${dateStamp}.png`;

    setImageShareNote(null);
    try {
      const result = await shareOrDownloadRosterImage(
        canvas,
        filename,
        `Watchpost Weekly Roster — ${siteName}`
      );
      if (result === 'downloaded') {
        setImageShareNote(
          'Saved to your Downloads folder — attach it in WhatsApp yourself (your browser/device doesn\'t support sharing a file directly).'
        );
      } else {
        setImageShareNote(null);
      }
    } catch {
      setImageShareNote('Could not generate the weekly roster image. Try again.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Weekly Roster · {siteName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Plan each day's posts and routes ahead of time — separate from live Clock In/Out status
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShareImage}
              disabled={entries.length === 0}
              title="Shares the whole week's roster image via your device's Share sheet (WhatsApp included, on supported devices); falls back to a download otherwise"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-slate-700 text-white hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>Share Image</span>
            </button>
            <button
              type="button"
              onClick={handleShareToWhatsApp}
              disabled={entries.length === 0}
              title="Opens WhatsApp with the whole week's roster and routes pre-filled — pick the site group and tap send"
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

      <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 w-fit">
        {DAYS_OF_WEEK.map((day) => (
          <button
            key={day}
            type="button"
            onClick={() => setActiveDay(day)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeDay === day
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            {day}
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-slate-400" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {DAY_FULL_NAME[activeDay]}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {dayEntries.length} {dayEntries.length === 1 ? 'assignment' : 'assignments'}
            </span>
          </div>
          <button
            type="button"
            onClick={startAdd}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Assignment</span>
          </button>
        </div>

        {form && (
          <div className="px-4 py-4 bg-blue-50/50 dark:bg-blue-950/20 border-b border-slate-200 dark:border-slate-700 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <label className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <span className="block font-medium">Day</span>
                <select
                  value={form.dayOfWeek}
                  onChange={(e) =>
                    setForm({ ...form, dayOfWeek: e.target.value as DayOfWeek })
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                >
                  {DAYS_OF_WEEK.map((day) => (
                    <option key={day} value={day}>
                      {DAY_FULL_NAME[day]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <span className="block font-medium">Shift</span>
                <select
                  value={form.shiftName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      shiftName: e.target.value as WeeklyRosterEntry['shiftName'],
                    })
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                >
                  {SHIFT_NAMES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <span className="block font-medium">Guard</span>
                <select
                  value={form.guardId}
                  onChange={(e) => {
                    const guard = guardById.get(e.target.value);
                    setForm({
                      ...form,
                      guardId: e.target.value,
                      post: form.post || guard?.post || '',
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                >
                  {guards.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.callsign} {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <span className="block font-medium">Post</span>
                <input
                  type="text"
                  value={form.post}
                  onChange={(e) => setForm({ ...form, post: e.target.value })}
                  placeholder="e.g. North Gatehouse"
                  className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                />
              </label>
              <label className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <span className="block font-medium">Route</span>
                <select
                  value={form.routeId ?? ''}
                  onChange={(e) =>
                    setForm({ ...form, routeId: e.target.value || null })
                  }
                  title="Which patrol route the guard should follow for this day's assignment"
                  className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                >
                  <option value="">No route</option>
                  {routes.map((route) => (
                    <option key={route.id} value={route.id}>
                      {route.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={saveForm}
                disabled={!form.guardId || !form.post.trim()}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {editingId ? 'Save Changes' : 'Add to Roster'}
              </button>
              <button
                type="button"
                onClick={cancelForm}
                className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {SHIFT_NAMES.map((shiftName) => {
          const rows = dayEntries.filter((e) => e.shiftName === shiftName);
          if (rows.length === 0) return null;
          return (
            <div key={shiftName}>
              <div className="px-4 py-1.5 bg-slate-100 dark:bg-slate-800/40 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {shiftName}
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 dark:text-slate-400">
                    <th className="px-4 py-1.5 font-medium">Guard</th>
                    <th className="px-4 py-1.5 font-medium">Post</th>
                    <th className="px-4 py-1.5 font-medium">Route</th>
                    <th className="px-4 py-1.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((entry) => {
                    const routeName = entry.routeId
                      ? routeNameById.get(entry.routeId) ?? 'Unassigned route'
                      : 'No route assigned';
                    return (
                      <tr
                        key={entry.id}
                        className="border-t border-slate-100 dark:border-slate-800"
                      >
                        <td className="px-4 py-2 text-slate-900 dark:text-slate-100">
                          {entry.callsign} {entry.guardName}
                        </td>
                        <td className="px-4 py-2 text-slate-700 dark:text-slate-300">
                          {entry.post}
                        </td>
                        <td className="px-4 py-2 text-slate-500 dark:text-slate-400">
                          {routeName}
                        </td>
                        <td className="px-4 py-2">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(entry)}
                              title="Edit this assignment"
                              className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteEntry(entry.id)}
                              title="Remove this assignment"
                              className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}

        {dayEntries.length === 0 && !form && (
          <p className="px-4 py-8 text-center text-xs text-slate-400 dark:text-slate-500">
            No assignments yet for {DAY_FULL_NAME[activeDay]}. Click "Add Assignment" to plan one.
          </p>
        )}
      </div>
    </div>
  );
}
