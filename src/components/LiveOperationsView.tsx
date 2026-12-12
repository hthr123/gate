import { TriangleAlert } from 'lucide-react';
import {
  ActivityLogEntry,
  Checkpoint,
  CheckpointStatus,
  Guard,
  GuardStatus,
  Incident,
  IncidentSeverity,
  IncidentStatus,
  PushAlert,
  SiteConfig,
  SiteMapsBriefing,
} from '../types';
import { formatDuration, getGuardStatusMeta } from '../utils/formatters';
import { GuardAvatar } from './GuardAvatar';
import { GuardInspector } from './GuardInspector';
import { SiteIntelligencePanel } from './SiteIntelligencePanel';
import { SiteMap } from './SiteMap';

interface LiveOperationsViewProps {
  site: SiteConfig;
  guards: Guard[];
  checkpoints: Checkpoint[];
  incidents: Incident[];
  pushAlerts: PushAlert[];
  activity: ActivityLogEntry[];
  siteBriefing?: SiteMapsBriefing;
  /** True while the fabricated per-second position/checkpoint simulation is
   * running. There is no real device feed behind this view (guards here tap
   * physical cards at readers, not phones) - this flag exists purely so the
   * UI can be honest about when it's showing made-up demo movement. */
  isSimulating: boolean;
  selectedGuardId: string | null;
  selectedCheckpointId: string | null;
  onSelectGuard: (guardId: string) => void;
  onSelectCheckpoint: (checkpointId: string) => void;
  onSelectIncident: (incidentId: string) => void;
  onVerifyCheckIn: (guardId: string) => void;
  onToggleAlert: (guardId: string) => void;
  onLogIncidentForGuard: (guardId: string) => void;
  onManualScanCheckpoint: (checkpointId: string) => void;
  onTriggerSampleOverdue: () => void;
  onTriggerSampleBreach: () => void;
  showDemoControls?: boolean;
  onFetchSiteBriefing: (coords?: {
    latitude: number;
    longitude: number;
  }) => Promise<void>;
  onSaveSiteLocation?: (updates: {
    latitude: number;
    longitude: number;
    address?: string;
  }) => void;
}

export function LiveOperationsView({
  site,
  guards,
  checkpoints,
  incidents,
  pushAlerts,
  activity,
  siteBriefing,
  isSimulating,
  selectedGuardId,
  selectedCheckpointId,
  onSelectGuard,
  onSelectCheckpoint,
  onSelectIncident,
  onVerifyCheckIn,
  onToggleAlert,
  onLogIncidentForGuard,
  onManualScanCheckpoint,
  onTriggerSampleOverdue,
  onTriggerSampleBreach,
  showDemoControls = true,
  onFetchSiteBriefing,
  onSaveSiteLocation,
}: LiveOperationsViewProps) {
  const onDutyGuards = guards.filter((g) => g.status !== GuardStatus.OFF_DUTY);
  const overdueOrAlertGuards = onDutyGuards.filter(
    (g) =>
      g.status === GuardStatus.OVERDUE_CHECKIN || g.status === GuardStatus.ALERT
  );

  const verifiedCheckpoints = checkpoints.filter(
    (cp) => cp.status === CheckpointStatus.VERIFIED
  );
  const overdueCheckpoints = checkpoints.filter(
    (cp) => cp.status === CheckpointStatus.OVERDUE
  );

  const openIncidents = incidents.filter(
    (i) => i.status !== IncidentStatus.RESOLVED
  );
  const criticalOrHighIncidents = openIncidents.filter(
    (i) =>
      i.severity === IncidentSeverity.CRITICAL ||
      i.severity === IncidentSeverity.HIGH
  );

  const compliancePct =
    onDutyGuards.length > 0
      ? Math.round(
          ((onDutyGuards.length - overdueOrAlertGuards.length) /
            onDutyGuards.length) *
            100
        )
      : 100;

  const selectedGuard =
    guards.find((g) => g.id === selectedGuardId) ?? null;
  const selectedCheckpoint =
    checkpoints.find((cp) => cp.id === selectedCheckpointId) ?? null;

  return (
    <div className="space-y-6">
      {isSimulating && (
        <div
          role="status"
          className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 text-xs"
        >
          <TriangleAlert className="h-4 w-4 mt-0.5 shrink-0" />
          <p>
            <span className="font-semibold">Demo simulation running.</span>{' '}
            Guard positions and checkpoint scans on this screen are
            auto-generated for demonstration and do not reflect real tap-card
            activity. Pause it from the sidebar once real checkpoint readers
            are reporting in.
          </p>
        </div>
      )}

      {/* 4-Column Operational KPI Strip */}
      <section
        aria-label="Operational Summary"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800"
      >
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Guards On Duty
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {onDutyGuards.length}{' '}
            <span className="text-base font-normal text-slate-400 dark:text-slate-500">
              / {guards.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {overdueOrAlertGuards.length > 0
              ? `${overdueOrAlertGuards.length} requiring attention`
              : 'All active posts staffed'}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Check-In Compliance
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {compliancePct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            15m lone-worker interval
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Checkpoints Verified
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {verifiedCheckpoints.length}{' '}
            <span className="text-base font-normal text-slate-400 dark:text-slate-500">
              / {checkpoints.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {overdueCheckpoints.length > 0
              ? `${overdueCheckpoints.length} overdue for scan`
              : 'Current patrol tour on schedule'}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open Incidents
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {openIncidents.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {criticalOrHighIncidents.length > 0
              ? `${criticalOrHighIncidents.length} high or critical priority`
              : 'No critical escalations'}
          </p>
        </div>
      </section>

      {/* Main Split Workspace: Map + Guard Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          <SiteMap
            site={site}
            guards={guards}
            checkpoints={checkpoints}
            incidents={incidents}
            pushAlerts={pushAlerts}
            selectedGuardId={selectedGuardId}
            selectedCheckpointId={selectedCheckpointId}
            onSelectGuard={onSelectGuard}
            onSelectCheckpoint={onSelectCheckpoint}
            onSelectIncident={onSelectIncident}
            onTriggerSampleOverdue={onTriggerSampleOverdue}
            onTriggerSampleBreach={onTriggerSampleBreach}
            showDemoControls={showDemoControls}
          />

          {/* Compact Quick-Select Active Units Strip */}
          <section
            aria-label="Active Site Units"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Assigned Units at {site.name}
              </h3>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {onDutyGuards.length} active
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {guards.map((guard) => {
                const meta = getGuardStatusMeta(guard.status);
                const isSelected = guard.id === selectedGuardId;
                const remaining = Math.max(
                  0,
                  guard.checkInIntervalSec - guard.lastCheckInSecAgo
                );

                return (
                  <button
                    key={guard.id}
                    type="button"
                    onClick={() => onSelectGuard(guard.id)}
                    className={`w-full flex items-center justify-between gap-4 px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <GuardAvatar
                        name={guard.name}
                        initials={guard.initials}
                        avatarUrl={guard.avatarUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                            {guard.callsign}
                          </span>
                          {guard.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {guard.post} · Shift {guard.shiftWindow}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-5 shrink-0">
                      <span className="hidden sm:inline font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {guard.status === GuardStatus.OFF_DUTY
                          ? '—'
                          : formatDuration(remaining)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.textClass}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                          aria-hidden="true"
                        />
                        <span>{meta.label}</span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <SiteIntelligencePanel
            site={site}
            briefing={siteBriefing}
            onFetchBriefing={onFetchSiteBriefing}
            onSaveSiteLocation={onSaveSiteLocation}
          />
        </div>

        <div className="xl:col-span-4">
          <GuardInspector
            selectedGuard={selectedGuard}
            selectedCheckpoint={selectedCheckpoint}
            recentActivity={activity}
            onVerifyCheckIn={onVerifyCheckIn}
            onToggleAlert={onToggleAlert}
            onLogIncidentForGuard={onLogIncidentForGuard}
            onManualScanCheckpoint={onManualScanCheckpoint}
          />
        </div>
      </div>
    </div>
  );
}
