import { useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  MapPin,
  Route,
} from 'lucide-react';
import {
  Checkpoint,
  CheckpointStatus,
  Guard,
  GuardStatus,
  Incident,
  IncidentStatus,
  PushAlert,
  SiteConfig,
} from '../types';

interface SiteMapProps {
  site: SiteConfig;
  guards: Guard[];
  checkpoints: Checkpoint[];
  incidents: Incident[];
  pushAlerts: PushAlert[];
  selectedGuardId: string | null;
  selectedCheckpointId: string | null;
  onSelectGuard: (guardId: string) => void;
  onSelectCheckpoint: (checkpointId: string) => void;
  onSelectIncident: (incidentId: string) => void;
  onTriggerSampleOverdue: () => void;
  onTriggerSampleBreach: () => void;
  showDemoControls?: boolean;
}

export function SiteMap({
  site,
  guards,
  checkpoints,
  incidents,
  pushAlerts,
  selectedGuardId,
  selectedCheckpointId,
  onSelectGuard,
  onSelectCheckpoint,
  onSelectIncident,
  onTriggerSampleOverdue,
  onTriggerSampleBreach,
  showDemoControls = true,
}: SiteMapProps) {
  const [showRoutes, setShowRoutes] = useState(true);
  const [showCheckpoints, setShowCheckpoints] = useState(true);

  const activeIncidents = incidents.filter(
    (inc) => inc.status !== IncidentStatus.RESOLVED
  );

  const guardRingColor = (status: GuardStatus) => {
    switch (status) {
      case GuardStatus.ON_PATROL:
        return '#16a34a';
      case GuardStatus.STATIONARY:
        return '#2563eb';
      case GuardStatus.OVERDUE_CHECKIN:
        return '#d97706';
      case GuardStatus.ALERT:
        return '#dc2626';
      case GuardStatus.OFF_DUTY:
        return '#64748b';
    }
  };

  const checkpointFill = (status: CheckpointStatus) => {
    switch (status) {
      case CheckpointStatus.VERIFIED:
        return '#16a34a';
      case CheckpointStatus.DUE_SOON:
        return '#d97706';
      case CheckpointStatus.OVERDUE:
        return '#dc2626';
    }
  };

  return (
    <section
      aria-label="Live Facility Patrol Map"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
    >
      {/* Map Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Facility Sector Map
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {site.name} · Click any guard or checkpoint to inspect
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRoutes((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
              showRoutes
                ? 'border-blue-600/30 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Route className="h-3.5 w-3.5" />
            <span>Patrol Routes</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCheckpoints((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
              showCheckpoints
                ? 'border-blue-600/30 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {showCheckpoints ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>Checkpoints</span>
          </button>

          {showDemoControls && (
            <>
            <button
              type="button"
              onClick={onTriggerSampleOverdue}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>Test Overdue</span>
            </button>
  
            <button
              type="button"
              onClick={onTriggerSampleBreach}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 transition-colors whitespace-nowrap"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>Trigger Sensor Push</span>
            </button>
            </>
          )}
        </div>
      </div>

      {/* Architectural SVG Map Canvas */}
      <div className="relative bg-slate-50 dark:bg-slate-950 p-3 sm:p-4">
        <svg
          viewBox="0 0 800 500"
          className="w-full h-auto max-h-[460px] select-none rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-[#0B1220]"
          role="img"
          aria-label={`Interactive patrol map for ${site.name}`}
        >
          <defs>
            <pattern
              id="grid-pattern"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="currentColor"
                className="text-slate-200/80 dark:text-slate-800/60"
                strokeWidth="0.75"
              />
            </pattern>
          </defs>

          {/* Subtle blueprint grid */}
          <rect width="800" height="500" fill="url(#grid-pattern)" />

          {/* Outer Perimeter Fence */}
          <rect
            x="32"
            y="26"
            width="736"
            height="442"
            rx="6"
            fill="none"
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-600"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />

          {/* Access Gates */}
          {site.gates.map((gate) => (
            <g key={gate.id}>
              {gate.orientation === 'horizontal' ? (
                <rect
                  x={gate.x - 28}
                  y={gate.y - 4}
                  width="56"
                  height="8"
                  rx="2"
                  className="fill-blue-600 dark:fill-blue-500"
                />
              ) : (
                <rect
                  x={gate.x - 4}
                  y={gate.y - 28}
                  width="8"
                  height="56"
                  rx="2"
                  className="fill-blue-600 dark:fill-blue-500"
                />
              )}
              <text
                x={gate.orientation === 'horizontal' ? gate.x : gate.x - 10}
                y={gate.orientation === 'horizontal' ? gate.y + 18 : gate.y + 4}
                textAnchor={gate.orientation === 'horizontal' ? 'middle' : 'end'}
                className="fill-slate-600 dark:fill-slate-400 text-[10px] font-mono"
              >
                {gate.label}
              </text>
            </g>
          ))}

          {/* Architectural Building Footprints */}
          {site.buildings.map((b) => (
            <g key={b.id}>
              <rect
                x={b.x}
                y={b.y}
                width={b.width}
                height={b.height}
                rx="4"
                className={
                  b.kind === 'gatehouse'
                    ? 'fill-slate-200/90 dark:fill-slate-800 stroke-slate-400 dark:stroke-slate-600'
                    : b.kind === 'parking'
                    ? 'fill-slate-200/40 dark:fill-slate-900/60 stroke-slate-300 dark:stroke-slate-700'
                    : 'fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-700'
                }
                strokeWidth="1.25"
              />
              <text
                x={b.x + 10}
                y={b.y + 20}
                className="fill-slate-700 dark:fill-slate-300 text-[11px] font-medium"
              >
                {b.label}
              </text>
            </g>
          ))}

          {/* Patrol Routes */}
          {showRoutes &&
            site.patrolRoutes.map((route) => {
              const pointsAttr = route.waypoints
                .map((wp) => `${wp.x},${wp.y}`)
                .join(' ');
              return (
                <polygon
                  key={route.id}
                  points={pointsAttr}
                  fill="none"
                  stroke="#3b82f6"
                  strokeOpacity="0.45"
                  strokeWidth="2"
                  strokeDasharray="5 5"
                />
              );
            })}

          {/* Checkpoints */}
          {showCheckpoints &&
            checkpoints.map((cp) => {
              const isSelected = cp.id === selectedCheckpointId;
              const fill = checkpointFill(cp.status);
              return (
                <g
                  key={cp.id}
                  transform={`translate(${cp.x}, ${cp.y})`}
                  onClick={() => onSelectCheckpoint(cp.id)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Checkpoint ${cp.code} ${cp.label}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCheckpoint(cp.id);
                    }
                  }}
                >
                  {isSelected && (
                    <rect
                      x="-12"
                      y="-12"
                      width="24"
                      height="24"
                      rx="5"
                      fill="none"
                      stroke="#3b82f6"
                      strokeWidth="2"
                    />
                  )}
                  <rect
                    x="-7"
                    y="-7"
                    width="14"
                    height="14"
                    rx="3"
                    fill={fill}
                    className="stroke-white dark:stroke-slate-950"
                    strokeWidth="1.5"
                  />
                  <text
                    x="0"
                    y="-12"
                    textAnchor="middle"
                    className="fill-slate-700 dark:fill-slate-300 text-[10px] font-mono font-medium"
                  >
                    {cp.code}
                  </text>
                </g>
              );
            })}

          {/* Active Sensor Breach Push Rings */}
          {pushAlerts
            .filter((a) => a.status === 'ACTIVE')
            .map((alert) => (
              <g key={alert.id} transform={`translate(${alert.x}, ${alert.y})`}>
                <circle
                  r="26"
                  fill="#dc2626"
                  fillOpacity="0.16"
                  stroke="#dc2626"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <circle r="6" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                <text
                  x="0"
                  y="-32"
                  textAnchor="middle"
                  className="fill-red-600 dark:fill-red-400 text-[10px] font-mono font-semibold"
                >
                  {alert.sensorCode} BREACH
                </text>
              </g>
            ))}

          {/* Active Incident Markers */}
          {activeIncidents.map((inc) => (
            <g
              key={inc.id}
              transform={`translate(${inc.x}, ${inc.y})`}
              onClick={() => onSelectIncident(inc.id)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Incident ${inc.id}: ${inc.title}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectIncident(inc.id);
                }
              }}
            >
              <polygon
                points="0,-13 12,9 -12,9"
                fill="#dc2626"
                className="stroke-white dark:stroke-slate-950"
                strokeWidth="1.5"
              />
              <text
                x="0"
                y="5"
                textAnchor="middle"
                className="fill-white text-[10px] font-bold"
              >
                !
              </text>
              <text
                x="0"
                y="21"
                textAnchor="middle"
                className="fill-red-700 dark:fill-red-400 text-[10px] font-mono font-semibold"
              >
                {inc.id}
              </text>
            </g>
          ))}

          {/* Live Guard Markers */}
          {guards.map((guard) => {
            const isSelected = guard.id === selectedGuardId;
            const ring = guardRingColor(guard.status);
            const isOffDuty = guard.status === GuardStatus.OFF_DUTY;
            return (
              <g
                key={guard.id}
                style={{
                  transform: `translate(${guard.position.x}px, ${guard.position.y}px)`,
                  transition: 'transform 450ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                onClick={() => onSelectGuard(guard.id)}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`Guard ${guard.callsign} ${guard.name}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectGuard(guard.id);
                  }
                }}
              >
                {isSelected && (
                  <circle
                    r="21"
                    fill="none"
                    stroke="#3b82f6"
                    strokeWidth="2"
                  />
                )}
                <circle
                  r="15"
                  fill={isOffDuty ? '#475569' : '#0f172a'}
                  stroke={ring}
                  strokeWidth="3"
                />
                <text
                  x="0"
                  y="3.5"
                  textAnchor="middle"
                  className="fill-white text-[10px] font-mono font-semibold"
                >
                  {guard.callsign}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Map Legend Strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400 px-1">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
              <span>On Patrol</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" aria-hidden="true" />
              <span>At Post</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-600" aria-hidden="true" />
              <span>Overdue Check-In</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" />
              <span>Alert / Incident</span>
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Checkpoint Square</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
              <span>Incident Pin</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
