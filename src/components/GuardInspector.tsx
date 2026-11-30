import {
  BatteryCharging,
  CheckCircle2,
  Clock,
  FilePlus2,
  Radio,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import {
  ActivityLogEntry,
  Checkpoint,
  Guard,
  GuardStatus,
} from '../types';
import {
  formatDuration,
  formatRelativeTime,
  getCheckpointStatusMeta,
  getGuardStatusMeta,
} from '../utils/formatters';
import { GuardAvatar } from './GuardAvatar';

interface GuardInspectorProps {
  selectedGuard: Guard | null;
  selectedCheckpoint: Checkpoint | null;
  recentActivity: ActivityLogEntry[];
  onVerifyCheckIn: (guardId: string) => void;
  onToggleAlert: (guardId: string) => void;
  onLogIncidentForGuard: (guardId: string) => void;
  onManualScanCheckpoint: (checkpointId: string) => void;
}

export function GuardInspector({
  selectedGuard,
  selectedCheckpoint,
  recentActivity,
  onVerifyCheckIn,
  onToggleAlert,
  onLogIncidentForGuard,
  onManualScanCheckpoint,
}: GuardInspectorProps) {
  return (
    <div className="flex flex-col gap-4">
      {/* Primary Inspector Panel */}
      <section
        aria-label="Selected Unit Inspector"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
      >
        {selectedCheckpoint && !selectedGuard ? (
          <div>
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                  {selectedCheckpoint.code} · {selectedCheckpoint.zone}
                </p>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedCheckpoint.label}
                </h2>
              </div>
              <span
                className={`text-xs font-medium whitespace-nowrap ${
                  getCheckpointStatusMeta(selectedCheckpoint.status).textClass
                }`}
              >
                {getCheckpointStatusMeta(selectedCheckpoint.status).label}
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-4 py-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Last Scanned</dt>
                <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatRelativeTime(selectedCheckpoint.lastScannedSecAgo)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Required Cadence</dt>
                <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  Every {Math.round(selectedCheckpoint.intervalSec / 60)}m
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Last Scanning Officer</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {selectedCheckpoint.lastGuardName}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => onManualScanCheckpoint(selectedCheckpoint.id)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Record Manual Checkpoint Scan</span>
            </button>
          </div>
        ) : selectedGuard ? (
          <div>
            {/* Guard Header */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <GuardAvatar
                  name={selectedGuard.name}
                  initials={selectedGuard.initials}
                  avatarUrl={selectedGuard.avatarUrl}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-200">
                      {selectedGuard.callsign}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{selectedGuard.badgeId}</span>
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {selectedGuard.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {selectedGuard.role} · {selectedGuard.post}
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  getGuardStatusMeta(selectedGuard.status).textClass
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    getGuardStatusMeta(selectedGuard.status).dotClass
                  }`}
                  aria-hidden="true"
                />
                <span>{getGuardStatusMeta(selectedGuard.status).label}</span>
              </span>
            </div>

            {/* Telemetry Metrics */}
            <dl className="grid grid-cols-3 gap-3 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <dt className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Check-In</span>
                </dt>
                <dd className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {selectedGuard.status === GuardStatus.OFF_DUTY
                    ? 'Off Shift'
                    : formatDuration(
                        Math.max(
                          0,
                          selectedGuard.checkInIntervalSec -
                            selectedGuard.lastCheckInSecAgo
                        )
                      )}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <BatteryCharging className="h-3.5 w-3.5" />
                  <span>Bodycam</span>
                </dt>
                <dd className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {selectedGuard.batteryPct}%
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Wifi className="h-3.5 w-3.5" />
                  <span>Radio</span>
                </dt>
                <dd className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {selectedGuard.radioDbm} dBm
                </dd>
              </div>
            </dl>

            <div className="py-3.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                Latest Field Note:{' '}
              </span>
              {selectedGuard.notes}
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onVerifyCheckIn(selectedGuard.id)}
                disabled={selectedGuard.status === GuardStatus.OFF_DUTY}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Radio className="h-3.5 w-3.5" />
                <span>Verify Check-In</span>
              </button>

              <button
                type="button"
                onClick={() => onLogIncidentForGuard(selectedGuard.id)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>Log Incident</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleAlert(selectedGuard.id)}
                disabled={selectedGuard.status === GuardStatus.OFF_DUTY}
                className={`sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                  selectedGuard.status === GuardStatus.ALERT
                    ? 'border-emerald-600/40 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50'
                    : 'border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>
                  {selectedGuard.status === GuardStatus.ALERT
                    ? 'Clear Wellness Alert'
                    : 'Flag Wellness Alert'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Select a guard or checkpoint on the sector map to inspect live status.
          </div>
        )}
      </section>

      {/* Live Dispatch Activity Feed */}
      <section
        aria-label="Recent Patrol Activity"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Site Dispatch Feed
          </h3>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {recentActivity.length} events
          </span>
        </div>

        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[260px] overflow-y-auto">
          {recentActivity.slice(0, 8).map((entry) => (
            <li key={entry.id} className="py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                  {entry.callsign} · {entry.guardName}
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {entry.timestamp}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {entry.message}
              </p>
            </li>
          ))}
          {recentActivity.length === 0 && (
            <li className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No dispatch events recorded for this site yet.
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
