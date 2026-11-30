import { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Users,
} from 'lucide-react';
import {
  ActivityLogEntry,
  Checkpoint,
  CheckpointStatus,
  Guard,
  GuardStatus,
  Incident,
  IncidentSeverity,
  IncidentStatus,
  PassDownLogRecord,
  PushAlert,
  ShiftAssignment,
  SiteConfig,
  VisitorRecord,
} from '../types';
import {
  formatRelativeTime,
  getCheckpointStatusMeta,
  getIncidentSeverityMeta,
  getIncidentStatusMeta,
} from '../utils/formatters';

interface ReportsViewProps {
  activeSite: SiteConfig;
  allSites: SiteConfig[];
  guards: Guard[];
  checkpoints: Checkpoint[];
  incidents: Incident[];
  shifts: ShiftAssignment[];
  pushAlerts: PushAlert[];
  activity?: ActivityLogEntry[];
  visitors?: VisitorRecord[];
  passDownLogs?: PassDownLogRecord[];
}

function parseShiftHours(windowStr: string): number {
  const parts = windowStr.split(/[–-]/);
  if (parts.length !== 2) return 8;
  const [startH, startM] = parts[0].split(':').map(Number);
  const [endH, endM] = parts[1].split(':').map(Number);
  if ([startH, startM, endH, endM].some(Number.isNaN)) return 8;
  let diff = endH * 60 + endM - (startH * 60 + startM);
  if (diff <= 0) diff += 24 * 60;
  return Math.round((diff / 60) * 10) / 10;
}

function getTodayDateString(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function ReportsView({
  activeSite,
  allSites,
  guards,
  checkpoints,
  incidents,
  shifts,
  pushAlerts,
  activity = [],
  visitors = [],
  passDownLogs = [],
}: ReportsViewProps) {
  const [reportMode, setReportMode] = useState<'dar' | 'executive'>('dar');
  const [scope, setScope] = useState<'site' | 'all'>('site');
  const [reportDate, setReportDate] = useState<string>(getTodayDateString);
  const [supervisorName, setSupervisorName] = useState<string>('Sarah Jenkins');

  const scopedGuards = useMemo(
    () => (scope === 'all' ? guards : guards.filter((g) => g.siteId === activeSite.id)),
    [scope, guards, activeSite.id]
  );

  const scopedCheckpoints = useMemo(
    () =>
      scope === 'all'
        ? checkpoints
        : checkpoints.filter((c) => c.siteId === activeSite.id),
    [scope, checkpoints, activeSite.id]
  );

  const scopedIncidents = useMemo(
    () =>
      scope === 'all'
        ? incidents
        : incidents.filter((i) => i.siteId === activeSite.id),
    [scope, incidents, activeSite.id]
  );

  const scopedShifts = useMemo(
    () => (scope === 'all' ? shifts : shifts.filter((s) => s.siteId === activeSite.id)),
    [scope, shifts, activeSite.id]
  );

  const scopedAlerts = useMemo(
    () =>
      scope === 'all'
        ? pushAlerts
        : pushAlerts.filter((p) => p.siteId === activeSite.id),
    [scope, pushAlerts, activeSite.id]
  );

  const scopedVisitors = useMemo(
    () => (scope === 'all' ? visitors : visitors.filter((v) => v.siteId === activeSite.id)),
    [scope, visitors, activeSite.id]
  );

  const scopedPassDowns = useMemo(
    () => (scope === 'all' ? passDownLogs : passDownLogs.filter((p) => p.siteId === activeSite.id)),
    [scope, passDownLogs, activeSite.id]
  );

  const handleExportDarCsv = () => {
    const lines: string[] = [];
    lines.push('WATCHPOST DAILY ACTIVITY REPORT (DAR) - CLIENT PROOF OF SERVICE');
    lines.push(`Facility:,"${activeSite.name}"`);
    lines.push(`Address:,"${activeSite.address}"`);
    lines.push(`Report Date:,"${reportDate}"`);
    lines.push(`Supervisor on Duty:,"${supervisorName}"`);
    lines.push(`Patrol Checkpoint Compliance:,"${complianceRate}%"`);
    lines.push('');
    lines.push('--- SECTION 1: CHECKPOINT VERIFICATION AUDIT TRAIL ---');
    lines.push('Checkpoint Code,Placard Label,Zone,Status,Last Scanning Guard,Interval');
    scopedCheckpoints.forEach((cp) => {
      lines.push(
        `"${cp.code}","${cp.label}","${cp.zone}","${cp.status}","${cp.lastGuardName}","${Math.round(
          cp.intervalSec / 60
        )}m"`
      );
    });
    lines.push('');
    lines.push('--- SECTION 2: INCIDENTS & HAZARDS LOG ---');
    lines.push('Incident ID,Title,Severity,Status,Reported Time,Zone,Officer,Description');
    scopedIncidents.forEach((inc) => {
      lines.push(
        `"${inc.id}","${inc.title.replace(/"/g, '""')}","${inc.severity}","${inc.status}","${
          inc.reportedAt
        }","${inc.zone}","${inc.assignedGuardName}","${inc.description.replace(/"/g, '""')}"`
      );
    });
    lines.push('');
    lines.push('--- SECTION 3: GATEHOUSE VISITOR & CONTRACTOR ACCESS ---');
    lines.push('Badge,Visitor Name,Company,Purpose,Plate,Host Tenant,Time In,Time Out,Status');
    scopedVisitors.forEach((v) => {
      lines.push(
        `"${v.badgeNumber}","${v.visitorName.replace(/"/g, '""')}","${v.company.replace(
          /"/g,
          '""'
        )}","${v.purpose}","${v.vehiclePlate || 'Pedestrian'}","${v.hostPerson}","${
          v.checkedInAt
        }","${v.checkedOutAt || 'On Site'}","${v.status}"`
      );
    });
    lines.push('');
    lines.push('--- SECTION 4: SHIFT PASS-DOWN & EQUIPMENT HANDOFF ---');
    lines.push(
      'Handoff ID,Shift Window,Outgoing Officer,Incoming Officer,Keys Verified,Radios Verified,Vehicle Mileage'
    );
    scopedPassDowns.forEach((pd) => {
      lines.push(
        `"${pd.id}","${pd.shiftWindow}","${pd.outgoingGuardCallsign} (${pd.outgoingGuardName})","${
          pd.incomingGuardCallsign
        } (${pd.incomingGuardName})","${pd.keysAccountedFor ? 'YES' : 'NO'}","${
          pd.radiosAccountedFor ? 'YES' : 'NO'
        }","${pd.patrolVehicleMileage || 'N/A'}"`
      );
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + lines.join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `watchpost-dar-${activeSite.id}-${reportDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Aggregated Metrics
  const verifiedCount = scopedCheckpoints.filter(
    (c) => c.status === CheckpointStatus.VERIFIED
  ).length;
  const dueSoonCount = scopedCheckpoints.filter(
    (c) => c.status === CheckpointStatus.DUE_SOON
  ).length;
  const overdueCpCount = scopedCheckpoints.filter(
    (c) => c.status === CheckpointStatus.OVERDUE
  ).length;
  const complianceRate =
    scopedCheckpoints.length > 0
      ? Math.round((verifiedCount / scopedCheckpoints.length) * 100)
      : 100;

  const openIncidents = scopedIncidents.filter(
    (i) => i.status === IncidentStatus.OPEN
  ).length;
  const investigatingIncidents = scopedIncidents.filter(
    (i) => i.status === IncidentStatus.INVESTIGATING
  ).length;
  const resolvedIncidents = scopedIncidents.filter(
    (i) => i.status === IncidentStatus.RESOLVED
  ).length;
  const criticalHighIncidents = scopedIncidents.filter(
    (i) =>
      i.severity === IncidentSeverity.CRITICAL ||
      i.severity === IncidentSeverity.HIGH
  ).length;

  const activeShiftHours = scopedShifts
    .filter((s) => s.status === 'ACTIVE')
    .reduce((acc, s) => acc + parseShiftHours(s.window), 0);
  const completedShiftHours = scopedShifts
    .filter((s) => s.status === 'COMPLETED')
    .reduce((acc, s) => acc + parseShiftHours(s.window), 0);
  const scheduledShiftHours = scopedShifts
    .filter((s) => s.status === 'SCHEDULED')
    .reduce((acc, s) => acc + parseShiftHours(s.window), 0);
  const totalShiftHours = activeShiftHours + completedShiftHours + scheduledShiftHours;
  const loggedDutyHours = activeShiftHours + completedShiftHours;

  const onDutyCount = scopedGuards.filter(
    (g) => g.status !== GuardStatus.OFF_DUTY
  ).length;
  const acknowledgedAlerts = scopedAlerts.filter(
    (a) => a.status === 'ACKNOWLEDGED'
  ).length;

  const siteNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    allSites.forEach((s) => {
      map[s.id] = s.name;
    });
    return map;
  }, [allSites]);

  const scopeLabel =
    scope === 'all' ? 'All Monitored Facilities' : activeSite.name;

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    let y = 18;

    const ensureSpace = (needed: number) => {
      if (y + needed > pageHeight - 18) {
        doc.addPage();
        y = 18;
      }
    };

    // Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text('WATCHPOST — DAILY PATROL SUMMARY REPORT', 14, y);
    y += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Facility Scope: ${scopeLabel}`, 14, y);
    doc.text(`Report Date: ${reportDate}`, pageWidth - 14, y, { align: 'right' });
    y += 5;
    doc.text(`Prepared By: ${supervisorName || 'Shift Supervisor'}`, 14, y);
    doc.text(
      `Generated: ${new Date().toLocaleTimeString('en-GB', { hour12: false })}`,
      pageWidth - 14,
      y,
      { align: 'right' }
    );
    y += 5;

    doc.setDrawColor(203, 213, 225);
    doc.line(14, y, pageWidth - 14, y);
    y += 8;

    // Executive KPI Grid
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('1. Executive Summary', 14, y);
    y += 6;

    const summaryRows = [
      ['Total Incidents Logged', `${scopedIncidents.length} (${openIncidents} Open, ${investigatingIncidents} Investigating, ${resolvedIncidents} Resolved)`],
      ['High / Critical Incidents', `${criticalHighIncidents}`],
      ['Checkpoint Compliance Rate', `${complianceRate}% (${verifiedCount}/${scopedCheckpoints.length} Verified, ${dueSoonCount} Due Soon, ${overdueCpCount} Overdue)`],
      ['Logged Duty Shift Hours', `${loggedDutyHours.toFixed(1)} hrs (${activeShiftHours.toFixed(1)} hrs Active, ${completedShiftHours.toFixed(1)} hrs Completed)`],
      ['Total 24h Scheduled Hours', `${totalShiftHours.toFixed(1)} hrs across ${scopedShifts.length} post assignments`],
      ['Personnel & Sensor Alerts', `${onDutyCount}/${scopedGuards.length} Guards On Duty · ${scopedAlerts.length} Push Alerts (${acknowledgedAlerts} Acknowledged)`],
    ];

    doc.setFontSize(9);
    summaryRows.forEach(([label, val]) => {
      ensureSpace(6);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 65, 85);
      doc.text(label, 14, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(val, 72, y);
      y += 5.5;
    });

    y += 5;

    // Section 2: Checkpoint Compliance
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Checkpoint Compliance Breakdown', 14, y);
    y += 6;

    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Code', 14, y);
    doc.text('Checkpoint & Zone', 34, y);
    doc.text('Last Officer', 112, y);
    doc.text('Last Scan', 150, y);
    doc.text('Status', pageWidth - 14, y, { align: 'right' });
    y += 2;
    doc.line(14, y, pageWidth - 14, y);
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    scopedCheckpoints.forEach((cp) => {
      ensureSpace(6);
      doc.setTextColor(15, 23, 42);
      doc.text(cp.code, 14, y);
      doc.text(`${cp.label} (${cp.zone})`.slice(0, 44), 34, y);
      doc.text(cp.lastGuardName.slice(0, 20), 112, y);
      doc.text(formatRelativeTime(cp.lastScannedSecAgo), 150, y);
      doc.text(getCheckpointStatusMeta(cp.status).label, pageWidth - 14, y, {
        align: 'right',
      });
      y += 5;
    });

    y += 5;

    // Section 3: Shift Hours Breakdown
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('3. Shift Hours & Post Coverage', 14, y);
    y += 6;

    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Officer', 14, y);
    doc.text('Post', 64, y);
    doc.text('Rotation', 118, y);
    doc.text('Hours', 154, y);
    doc.text('Status', pageWidth - 14, y, { align: 'right' });
    y += 2;
    doc.line(14, y, pageWidth - 14, y);
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    scopedShifts.forEach((sh) => {
      ensureSpace(6);
      doc.setTextColor(15, 23, 42);
      doc.text(`${sh.callsign} ${sh.guardName}`.slice(0, 26), 14, y);
      doc.text(sh.post.slice(0, 28), 64, y);
      doc.text(`${sh.shiftName} (${sh.window})`, 118, y);
      doc.text(`${parseShiftHours(sh.window).toFixed(1)}h`, 154, y);
      doc.text(sh.status, pageWidth - 14, y, { align: 'right' });
      y += 5;
    });

    y += 5;

    // Section 4: Incidents Summary
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('4. Incident Reports', 14, y);
    y += 6;

    if (scopedIncidents.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text('No incidents recorded for the selected scope.', 14, y);
      y += 6;
    } else {
      scopedIncidents.forEach((inc) => {
        ensureSpace(14);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        doc.text(
          `${inc.id} · [${getIncidentSeverityMeta(inc.severity).label}] ${inc.title}`.slice(0, 82),
          14,
          y
        );
        y += 4.5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        doc.text(
          `Time: ${inc.reportedAt} | Zone: ${inc.zone} | Officer: ${inc.assignedGuardName} | Status: ${getIncidentStatusMeta(inc.status).label}`,
          14,
          y
        );
        y += 4;
        const wrappedDesc = doc.splitTextToSize(inc.description, pageWidth - 28);
        doc.text(wrappedDesc, 14, y);
        y += wrappedDesc.length * 4 + 3;
      });
    }

    // Supervisor Sign-Off
    ensureSpace(22);
    y += 4;
    doc.setDrawColor(203, 213, 225);
    doc.line(14, y, pageWidth - 14, y);
    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`Supervisor Signature: ___________________________`, 14, y);
    doc.text(`Date: ${reportDate}`, pageWidth - 14, y, { align: 'right' });

    const filenameSlug = scope === 'all' ? 'all-sites' : activeSite.id;
    doc.save(`watchpost-daily-report-${filenameSlug}-${reportDate}.pdf`);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Screen Toolbar (hidden when printing) */}
      <div className="print:hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Patrol & Compliance Reports
            </h2>
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setReportMode('dar')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  reportMode === 'dar'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Daily Activity Report (DAR)
              </button>
              <button
                type="button"
                onClick={() => setReportMode('executive')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  reportMode === 'executive'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Executive PDF
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {reportMode === 'dar'
              ? 'Client-ready proof of service, verified checkpoints, gatehouse traffic, and shift handoffs'
              : 'Aggregated incidents, checkpoint compliance rates, and shift coverage hours ready for PDF export'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setScope('site')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'site'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {activeSite.name}
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All Facilities
            </button>
          </div>

          <input
            type="date"
            aria-label="Report date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
          />

          <button
            type="button"
            onClick={handleExportDarCsv}
            title="Download CSV / Excel spreadsheet"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print DAR</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* Formal Report Sheet (On-screen preview + Print surface) */}
      <article className="bg-white dark:bg-slate-900 print:bg-white print:text-slate-900 border border-slate-200 dark:border-slate-800 print:border-slate-300 rounded-xl print:rounded-none overflow-hidden">
        {/* Report Document Header */}
        <header className="p-6 border-b border-slate-200 dark:border-slate-800 print:border-slate-300 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wider uppercase text-blue-600 dark:text-blue-400 print:text-slate-800">
              {reportMode === 'dar'
                ? 'Client Daily Activity Report (DAR) · Official Proof of Service'
                : 'Watchpost Operations Summary'}
            </p>
            <h3 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50 print:text-slate-950 mt-0.5">
              {reportMode === 'dar'
                ? 'Security Tour & Facility Activity Report'
                : 'Daily Patrol & Compliance Report'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 print:text-slate-700 mt-1">
              {scopeLabel}
              {scope === 'site' ? ` · ${activeSite.address}` : ''}
            </p>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600 sm:text-right space-y-1">
            <div>
              Report Date:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-200 print:text-slate-950">
                {reportDate}
              </span>
            </div>
            <div className="flex items-center sm:justify-end gap-1.5">
              <span>Supervisor:</span>
              <input
                type="text"
                value={supervisorName}
                onChange={(e) => setSupervisorName(e.target.value)}
                aria-label="Preparing supervisor name"
                className="print:hidden w-36 bg-transparent border-b border-slate-300 dark:border-slate-700 focus:border-blue-600 focus:outline-none text-slate-900 dark:text-slate-100 font-medium text-right"
              />
              <span className="hidden print:inline font-medium text-slate-950">
                {supervisorName}
              </span>
            </div>
          </div>
        </header>

        {/* Aggregated 4-Column Summary Strip */}
        <section
          aria-label="Daily Report Metrics"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border-b border-slate-200 dark:border-slate-800 print:border-slate-300 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 print:divide-slate-300"
        >
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
              Checkpoint Compliance Rate
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 print:text-slate-950">
              {complianceRate}%
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 print:text-slate-600 tabular-nums">
              {verifiedCount}/{scopedCheckpoints.length} Verified · {overdueCpCount} Overdue
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
              Total Incidents Logged
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50 print:text-slate-950">
              {scopedIncidents.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 print:text-slate-600 tabular-nums">
              {openIncidents} Open · {resolvedIncidents} Resolved
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
              Gatehouse Visitors & Freight
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50 print:text-slate-950">
              {scopedVisitors.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 print:text-slate-600 tabular-nums">
              {scopedVisitors.filter((v) => v.status === 'ON_SITE').length} on site · {scopedVisitors.filter((v) => v.purpose === 'delivery').length} deliveries
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
              Officers on Duty & Handoffs
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50 print:text-slate-950">
              {onDutyCount}{' '}
              <span className="text-base font-normal text-slate-400">
                / {scopedGuards.length}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 print:text-slate-600 tabular-nums">
              {scopedPassDowns.length} Shift Handoff(s) recorded
            </p>
          </div>
        </section>

        {reportMode === 'dar' ? (
          <>
            {/* Section 1: Checkpoint Patrol Tour Audit Trail */}
            <section className="p-6 border-b border-slate-200 dark:border-slate-800 print:border-slate-300 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                    1. Checkpoint Verification Audit Trail
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600">
                    Time-stamped electronic proof of presence & mobile QR placarding
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400 print:text-slate-700 font-semibold">
                  {complianceRate}% Compliance ({verifiedCount}/{scopedCheckpoints.length} Verified)
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 print:border-slate-300 text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
                      <th className="py-2 pr-4">Code</th>
                      <th className="py-2 pr-4">Checkpoint & Location</th>
                      <th className="py-2 pr-4">Scanning Officer</th>
                      <th className="py-2 pr-4">Last Verified</th>
                      <th className="py-2 pr-4">Cadence</th>
                      <th className="py-2 text-right">Geofence / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 print:divide-slate-200 text-xs sm:text-sm">
                    {scopedCheckpoints.map((cp) => {
                      const meta = getCheckpointStatusMeta(cp.status);
                      const isVerified = cp.status === CheckpointStatus.VERIFIED;
                      return (
                        <tr key={cp.id}>
                          <td className="py-2.5 pr-4 font-mono text-xs font-bold text-slate-900 dark:text-slate-100 print:text-slate-950 whitespace-nowrap">
                            {cp.code}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-900 dark:text-slate-100 print:text-slate-950">
                            {cp.label}{' '}
                            <span className="text-slate-500 dark:text-slate-400 print:text-slate-600">
                              · {cp.zone}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-300 print:text-slate-700 whitespace-nowrap">
                            {cp.lastGuardName}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 print:text-slate-700 whitespace-nowrap">
                            {formatRelativeTime(cp.lastScannedSecAgo)}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {Math.round(cp.intervalSec / 60)}m req
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                                isVerified
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : meta.textClass
                              }`}
                            >
                              {isVerified && <CheckCircle2 className="h-3 w-3" />}
                              <span>{isVerified ? 'GPS Verified' : meta.label}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 2: Gatehouse Visitor & Vendor Access Log */}
            <section className="p-6 border-b border-slate-200 dark:border-slate-800 print:border-slate-300 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                    2. Gatehouse Visitor & Freight Access Log
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600">
                    Vehicle and contractor ingress/egress records with issued badge numbers
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 print:text-slate-600">
                  {scopedVisitors.length} Total Visits Processed
                </span>
              </div>

              {scopedVisitors.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 print:border-slate-300 font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
                        <th className="py-2 pr-3">Badge</th>
                        <th className="py-2 pr-3">Visitor / Company</th>
                        <th className="py-2 pr-3">Purpose</th>
                        <th className="py-2 pr-3">Vehicle</th>
                        <th className="py-2 pr-3">Host Tenant</th>
                        <th className="py-2 pr-3">In / Out</th>
                        <th className="py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 print:divide-slate-200">
                      {scopedVisitors.map((v) => (
                        <tr key={v.id}>
                          <td className="py-2 pr-3 font-mono font-bold text-slate-900 dark:text-slate-100 print:text-slate-950">
                            {v.badgeNumber}
                          </td>
                          <td className="py-2 pr-3">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {v.visitorName}
                            </span>
                            <span className="text-slate-500 ml-1.5">({v.company})</span>
                          </td>
                          <td className="py-2 pr-3 uppercase font-semibold text-[10px] text-slate-600 dark:text-slate-400">
                            {v.purpose}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {v.vehiclePlate || 'Pedestrian'}
                          </td>
                          <td className="py-2 pr-3 text-slate-700 dark:text-slate-300">
                            {v.hostPerson}
                          </td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            {v.checkedInAt} {v.checkedOutAt ? `→ ${v.checkedOutAt}` : ''}
                          </td>
                          <td className="py-2 text-right font-semibold">
                            {v.status === 'ON_SITE' ? (
                              <span className="text-emerald-600 dark:text-emerald-400">On Site</span>
                            ) : (
                              <span className="text-slate-500">Checked Out</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="py-3 text-xs text-slate-400">No visitor records logged for this period.</p>
              )}
            </section>

            {/* Section 3: Daily Incident Log */}
            <section className="p-6 border-b border-slate-200 dark:border-slate-800 print:border-slate-300 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                    3. Incident & Security Exception Log
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600">
                    Detailed record of safety, perimeter, and operational occurrences
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 print:text-slate-600">
                  {scopedIncidents.length} total · {criticalHighIncidents} high/critical
                </span>
              </div>

              {scopedIncidents.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 print:divide-slate-200">
                  {scopedIncidents.map((inc) => {
                    const sevMeta = getIncidentSeverityMeta(inc.severity);
                    const statMeta = getIncidentStatusMeta(inc.status);
                    return (
                      <div key={inc.id} className="py-3 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                              {inc.id}
                            </span>
                            {inc.title}
                          </div>
                          <div className="flex items-center gap-3 text-xs">
                            <span className={`font-medium ${sevMeta.textClass} print:text-slate-950`}>
                              {sevMeta.label}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span className={`font-medium ${statMeta.textClass} print:text-slate-950`}>
                              {statMeta.label}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                          {inc.description}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 print:text-slate-600 tabular-nums">
                          Time: {inc.reportedAt} · Zone: {inc.zone} · Officer: {inc.assignedGuardName}
                          {inc.resolutionNote ? ` · Resolution: ${inc.resolutionNote}` : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="py-3 text-xs text-slate-400">No security incidents logged for this period.</p>
              )}
            </section>

            {/* Section 4: Shift Handoff & Standing Post Directives */}
            <section className="p-6 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                    4. Shift Pass-Down & Equipment Handover
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 print:text-slate-600">
                    Verification of master key sets, radio banks, and outgoing officer standing orders
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 print:text-slate-600">
                  {scopedPassDowns.length} Handoff(s) Documented
                </span>
              </div>

              {scopedPassDowns.length > 0 ? (
                <div className="space-y-3">
                  {scopedPassDowns.map((pd) => (
                    <div
                      key={pd.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono">
                          {pd.shiftName} ({pd.shiftWindow})
                        </span>
                        <span className="text-slate-500">Logged at {pd.loggedAt}</span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        Outgoing: <strong>{pd.outgoingGuardCallsign} ({pd.outgoingGuardName})</strong> → Incoming:{' '}
                        <strong>{pd.incomingGuardCallsign} ({pd.incomingGuardName})</strong>
                      </div>
                      <div className="text-slate-500 text-[11px]">
                        Keys Accounted: {pd.keysAccountedFor ? 'YES' : 'DISCREPANCY'} · Radios Charged:{' '}
                        {pd.radiosAccountedFor ? 'YES' : 'NO'}
                        {pd.patrolVehicleMileage ? ` · Patrol Vehicle: ${pd.patrolVehicleMileage} mi` : ''}
                      </div>
                      {pd.openHazards && (
                        <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-[11px]">
                          <strong>Facility Advisory:</strong> {pd.openHazards}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-3 text-xs text-slate-400">No shift handoff logs recorded for this period.</p>
              )}

              {/* Client & Supervisor Dual Sign-Off */}
              <div className="pt-8 mt-6 border-t border-slate-300 dark:border-slate-700 grid grid-cols-2 gap-8 text-xs text-slate-700 dark:text-slate-300 print:text-black">
                <div>
                  <p className="font-semibold mb-6">Security Shift Supervisor Verification:</p>
                  <p className="border-b border-slate-400 dark:border-slate-600 pb-1 mb-1 font-mono text-[11px]">
                    Signature: {supervisorName} (Officer in Charge)
                  </p>
                  <p className="text-[10px] text-slate-500">Date: {reportDate}</p>
                </div>

                <div>
                  <p className="font-semibold mb-6">Client / Property Representative Acknowledgement:</p>
                  <p className="border-b border-slate-400 dark:border-slate-600 pb-1 mb-1 font-mono text-[11px]">
                    Signature: _____________________________________
                  </p>
                  <p className="text-[10px] text-slate-500">Printed Name & Title: __________________________</p>
                </div>
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Section 1: Checkpoint Compliance Breakdown */}
            <section className="p-6 border-b border-slate-200 dark:border-slate-800 print:border-slate-300 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                  Checkpoint Compliance Summary
                </h4>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 print:text-slate-600">
                  {complianceRate}% verified on schedule
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 print:border-slate-300 text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
                      <th className="py-2 pr-4">Code</th>
                      {scope === 'all' && <th className="py-2 pr-4">Facility</th>}
                      <th className="py-2 pr-4">Location & Zone</th>
                      <th className="py-2 pr-4">Last Officer</th>
                      <th className="py-2 pr-4 text-right">Last Scan</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 print:divide-slate-200 text-xs sm:text-sm">
                    {scopedCheckpoints.map((cp) => {
                      const meta = getCheckpointStatusMeta(cp.status);
                      return (
                        <tr key={cp.id}>
                          <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950 whitespace-nowrap">
                            {cp.code}
                          </td>
                          {scope === 'all' && (
                            <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300 print:text-slate-700 whitespace-nowrap">
                              {siteNameMap[cp.siteId]}
                            </td>
                          )}
                          <td className="py-2.5 pr-4 text-slate-900 dark:text-slate-100 print:text-slate-950">
                            {cp.label}{' '}
                            <span className="text-slate-500 dark:text-slate-400 print:text-slate-600">
                              · {cp.zone}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-300 print:text-slate-700 whitespace-nowrap">
                            {cp.lastGuardName}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 print:text-slate-700 whitespace-nowrap">
                            {formatRelativeTime(cp.lastScannedSecAgo)}
                          </td>
                          <td className={`py-2.5 text-right font-medium whitespace-nowrap ${meta.textClass} print:text-slate-950`}>
                            {meta.label}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 2: Shift Hours Coverage */}
            <section className="p-6 border-b border-slate-200 dark:border-slate-800 print:border-slate-300 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                  Shift Hours & Post Coverage
                </h4>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 print:text-slate-600">
                  Total Scheduled: {totalShiftHours.toFixed(1)} hrs
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 print:border-slate-300 text-xs font-medium text-slate-500 dark:text-slate-400 print:text-slate-600">
                      <th className="py-2 pr-4">Officer</th>
                      {scope === 'all' && <th className="py-2 pr-4">Facility</th>}
                      <th className="py-2 pr-4">Post</th>
                      <th className="py-2 pr-4">Rotation</th>
                      <th className="py-2 pr-4 text-right">Hours</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 print:divide-slate-200 text-xs sm:text-sm">
                    {scopedShifts.map((sh) => (
                      <tr key={sh.id}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100 print:text-slate-950 whitespace-nowrap">
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                            {sh.callsign}
                          </span>
                          {sh.guardName}
                        </td>
                        {scope === 'all' && (
                          <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300 print:text-slate-700 whitespace-nowrap">
                            {siteNameMap[sh.siteId]}
                          </td>
                        )}
                        <td className="py-2.5 pr-4 text-slate-700 dark:text-slate-300 print:text-slate-700 whitespace-nowrap">
                          {sh.post}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 print:text-slate-700 whitespace-nowrap">
                          {sh.shiftName} ({sh.window})
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 print:text-slate-950 whitespace-nowrap">
                          {parseShiftHours(sh.window).toFixed(1)}h
                        </td>
                        <td className="py-2.5 text-right font-medium text-slate-700 dark:text-slate-300 print:text-slate-950 whitespace-nowrap">
                          {sh.status === 'ACTIVE'
                            ? 'On Shift'
                            : sh.status === 'COMPLETED'
                            ? 'Completed'
                            : 'Scheduled'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 3: Daily Incident Log Summary */}
            <section className="p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                  Incident Log Summary
                </h4>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 print:text-slate-600">
                  {scopedIncidents.length} total · {criticalHighIncidents} high/critical
                </span>
              </div>

              {scopedIncidents.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 print:divide-slate-200">
                  {scopedIncidents.map((inc) => {
                    const sevMeta = getIncidentSeverityMeta(inc.severity);
                    const statMeta = getIncidentStatusMeta(inc.status);
                    return (
                      <div key={inc.id} className="py-3 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 print:text-slate-950">
                            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mr-2">
                              {inc.id}
                            </span>
                            {inc.title}
                          </div>
                          <div className="flex items-center gap-3 text-xs">
                            <span className={`font-medium ${sevMeta.textClass} print:text-slate-950`}>
                              {sevMeta.label}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span className={`font-medium ${statMeta.textClass} print:text-slate-950`}>
                              {statMeta.label}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                          {inc.description}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 print:text-slate-600 tabular-nums">
                          Time: {inc.reportedAt} · Zone: {inc.zone} · Officer: {inc.assignedGuardName}
                          {inc.photoEvidence && inc.photoEvidence.length > 0
                            ? ` · ${inc.photoEvidence.length} photo attachment(s)`
                            : ''}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                  No incidents recorded for this reporting scope.
                </p>
              )}

              {/* Print Sign-off Line */}
              <div className="hidden print:flex items-center justify-between pt-8 mt-6 border-t border-slate-300 text-xs text-slate-700">
                <span>Supervisor Sign-Off: _______________________________</span>
                <span>Date: {reportDate}</span>
              </div>
            </section>
          </>
        )}
      </article>
    </div>
  );
}
