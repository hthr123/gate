import { useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  FilePlus2,
  Radar,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  Guard,
  GuardStatus,
  PushAlert,
  SensorNode,
  SensorType,
} from '../types';

interface PushAlertsViewProps {
  siteName: string;
  sensors: SensorNode[];
  alerts: PushAlert[];
  guards: Guard[];
  browserPushPermission: NotificationPermission | 'unsupported';
  autoSensorSim: boolean;
  onRequestBrowserPush: () => void;
  onToggleSensorArmed: (sensorId: string) => void;
  onToggleAutoSensorSim: () => void;
  onTriggerSensorAlert: (sensorId: string) => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onDismissAlert: (alertId: string) => void;
  onConvertToIncident: (alert: PushAlert) => void;
}

export function PushAlertsView({
  siteName,
  sensors,
  alerts,
  guards,
  browserPushPermission,
  autoSensorSim,
  onRequestBrowserPush,
  onToggleSensorArmed,
  onToggleAutoSensorSim,
  onTriggerSensorAlert,
  onAcknowledgeAlert,
  onDismissAlert,
  onConvertToIncident,
}: PushAlertsViewProps) {
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'ACKNOWLEDGED'>('ALL');
  const activeGuards = guards.filter((g) => g.status !== GuardStatus.OFF_DUTY);

  const sensorTypeLabel = (type: SensorType) => {
    switch (type) {
      case 'MOTION_SENSOR':
        return 'Motion Sensor';
      case 'PERIMETER_BREACH':
        return 'Perimeter Breach';
      case 'DOOR_CONTACT':
        return 'Door Contact';
    }
  };

  const filteredAlerts = alerts.filter((a) => {
    if (filter === 'ALL') return a.status !== 'DISMISSED';
    return a.status === filter;
  });

  return (
    <div className="space-y-6">
      {/* Header & Push Channel Configuration */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Real-Time Push Alerts & Sensors · {siteName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Automated push dispatch to on-duty guard units ({activeGuards.length} active) upon motion or perimeter breach detection
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleAutoSensorSim}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              autoSensorSim
                ? 'border-blue-600/40 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
            }`}
          >
            <Radar className="h-3.5 w-3.5" />
            <span>
              {autoSensorSim ? 'Auto Sensor Feed: On' : 'Auto Sensor Feed: Off'}
            </span>
          </button>

          {browserPushPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={onRequestBrowserPush}
              disabled={browserPushPermission === 'granted'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>
                {browserPushPermission === 'granted'
                  ? 'Browser Push Enabled'
                  : browserPushPermission === 'denied'
                  ? 'Browser Push Blocked'
                  : 'Enable Browser Push'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Sensor Grid — Arm/Disarm & Trigger Push Test */}
      <section
        aria-label="Armed Facility Sensors"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Perimeter & Motion Sensors
          </h3>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {sensors.filter((s) => s.armed).length} / {sensors.length} armed
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {sensors.map((sensor) => (
            <div
              key={sensor.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
                    {sensor.code}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{sensorTypeLabel(sensor.type)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{sensor.zone}</span>
                </div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {sensor.label}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleSensorArmed(sensor.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                    sensor.armed
                      ? 'border-emerald-600/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{sensor.armed ? 'Armed' : 'Bypassed'}</span>
                </button>

                <button
                  type="button"
                  disabled={!sensor.armed}
                  onClick={() => onTriggerSensorAlert(sensor.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Trigger Push Alert</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Push Alert Dispatch History */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Dispatched Guard Push Alerts
          </h3>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'ALL', label: 'All Alerts' },
                { id: 'ACTIVE', label: 'Active' },
                { id: 'ACKNOWLEDGED', label: 'Acknowledged' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
          {filteredAlerts.map((alert) => {
            const isActive = alert.status === 'ACTIVE';
            return (
              <article key={alert.id} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
                        {alert.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium ${
                          isActive
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isActive ? 'Active Breach Alert' : 'Acknowledged'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{alert.sensorCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{alert.zone}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {alert.detectedAt}
                      </span>
                    </div>

                    <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {alert.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {alert.message}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onConvertToIncident(alert)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      <span>Log Incident</span>
                    </button>

                    {isActive && (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alert.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Acknowledge</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDismissAlert(alert.id)}
                      className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 whitespace-nowrap"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span>
                    Target Units: {alert.targetGuardCallsigns.join(', ')}
                  </span>
                  <span>
                    Acknowledged:{' '}
                    {alert.acknowledgedByCallsigns.length > 0
                      ? alert.acknowledgedByCallsigns.join(', ')
                      : 'Pending guard response'}
                  </span>
                  <span>
                    Channel:{' '}
                    {alert.deliveryChannel === 'IN_APP_AND_PUSH'
                      ? 'Mobile Push + Dispatch Console'
                      : 'Dispatch Console'}
                  </span>
                </div>
              </article>
            );
          })}

          {filteredAlerts.length === 0 && (
            <div className="py-10 text-center space-y-2">
              <BellRing className="h-7 w-7 mx-auto text-slate-400" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No push alerts in this view
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Trigger any armed motion or perimeter sensor above to test real-time guard push notifications.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
