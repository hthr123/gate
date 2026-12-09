import {
  CheckpointStatus,
  DayOfWeek,
  GuardStatus,
  IncidentSeverity,
  IncidentStatus,
} from '../types';

const JS_DAY_INDEX_TO_DAY_OF_WEEK: DayOfWeek[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

/** Today's day of week as our Mon-Sun DayOfWeek type (JS's getDay()
 * starts the week on Sunday, so this remaps it). */
export function getTodayDayOfWeek(date: Date = new Date()): DayOfWeek {
  return JS_DAY_INDEX_TO_DAY_OF_WEEK[date.getDay()];
}

export function shiftWindowLabel(
  shiftName: 'Morning' | 'Swing' | 'Night'
): string {
  return shiftName === 'Night'
    ? '22:00–06:00'
    : shiftName === 'Morning'
    ? '06:00–14:00'
    : '14:00–22:00';
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatRelativeTime(secondsAgo: number): string {
  const safe = Math.max(0, Math.floor(secondsAgo));
  if (safe < 60) return `${safe}s ago`;
  const mins = Math.floor(safe / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m ago` : `${hrs}h ago`;
}

export function getGuardStatusMeta(status: GuardStatus): {
  label: string;
  textClass: string;
  dotClass: string;
} {
  switch (status) {
    case GuardStatus.ON_PATROL:
      return {
        label: 'On Patrol',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        dotClass: 'bg-emerald-600 dark:bg-emerald-400',
      };
    case GuardStatus.STATIONARY:
      return {
        label: 'At Post',
        textClass: 'text-blue-700 dark:text-blue-400',
        dotClass: 'bg-blue-600 dark:bg-blue-400',
      };
    case GuardStatus.OVERDUE_CHECKIN:
      return {
        label: 'Check-In Overdue',
        textClass: 'text-amber-700 dark:text-amber-400',
        dotClass: 'bg-amber-600 dark:bg-amber-400',
      };
    case GuardStatus.ALERT:
      return {
        label: 'Wellness Alert',
        textClass: 'text-red-700 dark:text-red-400',
        dotClass: 'bg-red-600 dark:bg-red-500',
      };
    case GuardStatus.OFF_DUTY:
      return {
        label: 'Off Duty',
        textClass: 'text-slate-500 dark:text-slate-400',
        dotClass: 'bg-slate-400 dark:bg-slate-600',
      };
  }
}

export function getCheckpointStatusMeta(status: CheckpointStatus): {
  label: string;
  textClass: string;
  dotClass: string;
} {
  switch (status) {
    case CheckpointStatus.VERIFIED:
      return {
        label: 'Verified',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        dotClass: 'bg-emerald-600 dark:bg-emerald-400',
      };
    case CheckpointStatus.DUE_SOON:
      return {
        label: 'Due Soon',
        textClass: 'text-amber-700 dark:text-amber-400',
        dotClass: 'bg-amber-600 dark:bg-amber-400',
      };
    case CheckpointStatus.OVERDUE:
      return {
        label: 'Overdue',
        textClass: 'text-red-700 dark:text-red-400',
        dotClass: 'bg-red-600 dark:bg-red-500',
      };
  }
}

export function getIncidentSeverityMeta(severity: IncidentSeverity): {
  label: string;
  textClass: string;
  dotClass: string;
} {
  switch (severity) {
    case IncidentSeverity.CRITICAL:
      return {
        label: 'Critical',
        textClass: 'text-red-700 dark:text-red-400',
        dotClass: 'bg-red-600 dark:bg-red-500',
      };
    case IncidentSeverity.HIGH:
      return {
        label: 'High',
        textClass: 'text-amber-700 dark:text-amber-400',
        dotClass: 'bg-amber-600 dark:bg-amber-400',
      };
    case IncidentSeverity.MEDIUM:
      return {
        label: 'Medium',
        textClass: 'text-blue-700 dark:text-blue-400',
        dotClass: 'bg-blue-600 dark:bg-blue-400',
      };
    case IncidentSeverity.LOW:
      return {
        label: 'Low',
        textClass: 'text-slate-600 dark:text-slate-400',
        dotClass: 'bg-slate-400 dark:bg-slate-500',
      };
  }
}

export function getIncidentStatusMeta(status: IncidentStatus): {
  label: string;
  textClass: string;
} {
  switch (status) {
    case IncidentStatus.OPEN:
      return {
        label: 'Open',
        textClass: 'text-red-700 dark:text-red-400',
      };
    case IncidentStatus.INVESTIGATING:
      return {
        label: 'Investigating',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    case IncidentStatus.RESOLVED:
      return {
        label: 'Resolved',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
  }
}

export function formatClockNow(): string {
  const now = new Date();
  return now.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}
