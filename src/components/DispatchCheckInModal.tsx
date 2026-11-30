import { FormEvent, useState } from 'react';
import { Radio, X } from 'lucide-react';
import { Guard, GuardStatus, SiteConfig } from '../types';

interface DispatchCheckInModalProps {
  isOpen: boolean;
  site: SiteConfig;
  guards: Guard[];
  onClose: () => void;
  onDispatchCheckIn: (target: 'ALL' | string, note: string) => void;
}

export function DispatchCheckInModal({
  isOpen,
  site,
  guards,
  onClose,
  onDispatchCheckIn,
}: DispatchCheckInModalProps) {
  const activeGuards = guards.filter((g) => g.status !== GuardStatus.OFF_DUTY);
  const [target, setTarget] = useState<'ALL' | string>('ALL');
  const [note, setNote] = useState('Routine radio wellness confirmation logged.');

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onDispatchCheckIn(target, note.trim() || 'Radio check-in confirmed.');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-modal-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="checkin-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Record Radio Check-In
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {site.name} · Reset lone-worker check-in timers
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="checkin-target"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Target Guard or Unit
            </label>
            <select
              id="checkin-target"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            >
              <option value="ALL">
                All On-Duty Guards ({activeGuards.length} active)
              </option>
              {activeGuards.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.callsign} · {g.name} ({g.post})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="checkin-note"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Dispatch Verification Note
            </label>
            <input
              id="checkin-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Confirm Check-In</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
