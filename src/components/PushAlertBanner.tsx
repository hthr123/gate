import { BellRing, Check, FilePlus2, X } from 'lucide-react';
import { PushAlert } from '../types';

interface PushAlertBannerProps {
  alerts: PushAlert[];
  onAcknowledge: (alertId: string) => void;
  onDismiss: (alertId: string) => void;
  onConvertToIncident: (alert: PushAlert) => void;
}

export function PushAlertBanner({
  alerts,
  onAcknowledge,
  onDismiss,
  onConvertToIncident,
}: PushAlertBannerProps) {
  const activeAlerts = alerts.filter((a) => a.status === 'ACTIVE').slice(0, 2);

  if (activeAlerts.length === 0) return null;

  return (
    <div
      className="print:hidden fixed bottom-4 right-4 z-40 w-[calc(100%-2rem)] max-w-md space-y-2.5"
      role="region"
      aria-label="Real-time Guard Push Alerts"
    >
      {activeAlerts.map((alert) => {
        const isBreach = alert.sensorType === 'PERIMETER_BREACH';
        return (
          <div
            key={alert.id}
            className="bg-white dark:bg-slate-900 border border-red-300 dark:border-red-800 rounded-xl shadow-lg p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="mt-0.5 p-1.5 rounded-lg bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400 shrink-0">
                  <BellRing className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-red-700 dark:text-red-400">
                    <span className="font-semibold">
                      {isBreach ? 'PERIMETER BREACH' : 'MOTION SENSOR'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{alert.sensorCode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{alert.detectedAt}</span>
                  </div>
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {alert.title}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {alert.message}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1">
                    Push delivered to: {alert.targetGuardCallsigns.join(', ')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onDismiss(alert.id)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                aria-label="Dismiss push alert"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => onConvertToIncident(alert)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>Log Incident</span>
              </button>
              <button
                type="button"
                onClick={() => onAcknowledge(alert.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-red-600 text-white hover:bg-red-700 whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Acknowledge</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
