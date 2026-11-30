import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Plus,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  Incident,
  IncidentPhoto,
  IncidentSeverity,
  IncidentStatus,
} from '../types';
import {
  getIncidentSeverityMeta,
  getIncidentStatusMeta,
} from '../utils/formatters';

interface IncidentsViewProps {
  siteName: string;
  incidents: Incident[];
  onOpenLogIncident: () => void;
  onUpdateIncidentStatus: (
    incidentId: string,
    nextStatus: IncidentStatus,
    resolutionNote?: string
  ) => void;
}

type SeverityFilter = 'ALL' | IncidentSeverity;
type StatusFilter = 'ALL' | IncidentStatus;

export function IncidentsView({
  siteName,
  incidents,
  onOpenLogIncident,
  onUpdateIncidentStatus,
}: IncidentsViewProps) {
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolutionText, setResolutionText] = useState('');
  const [previewPhoto, setPreviewPhoto] = useState<IncidentPhoto | null>(null);

  const filtered = incidents.filter((inc) => {
    const matchesSeverity =
      severityFilter === 'ALL' || inc.severity === severityFilter;
    const matchesStatus =
      statusFilter === 'ALL' || inc.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      q === '' ||
      inc.id.toLowerCase().includes(q) ||
      inc.title.toLowerCase().includes(q) ||
      inc.zone.toLowerCase().includes(q) ||
      inc.assignedGuardName.toLowerCase().includes(q) ||
      inc.description.toLowerCase().includes(q);
    return matchesSeverity && matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Incident Log · {siteName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Field reports, severity triage, timestamps, and uploaded photo evidence
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search incidents..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onOpenLogIncident}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Log Incident</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'ALL', label: 'All Statuses' },
              { id: IncidentStatus.OPEN, label: 'Open' },
              { id: IncidentStatus.INVESTIGATING, label: 'Investigating' },
              { id: IncidentStatus.RESOLVED, label: 'Resolved' },
            ] as { id: StatusFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {(
            [
              { id: 'ALL', label: 'All Severities' },
              { id: IncidentSeverity.CRITICAL, label: 'Critical' },
              { id: IncidentSeverity.HIGH, label: 'High' },
              { id: IncidentSeverity.MEDIUM, label: 'Medium' },
              { id: IncidentSeverity.LOW, label: 'Low' },
            ] as { id: SeverityFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSeverityFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                severityFilter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Incident List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
        {filtered.map((inc) => {
          const sevMeta = getIncidentSeverityMeta(inc.severity);
          const statMeta = getIncidentStatusMeta(inc.status);
          const isResolvingThis = resolvingId === inc.id;

          return (
            <article key={inc.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
                      {inc.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={`inline-flex items-center gap-1.5 font-medium ${sevMeta.textClass}`}>
                      <span className={`h-2 w-2 rounded-full ${sevMeta.dotClass}`} aria-hidden="true" />
                      <span>{sevMeta.label} Severity</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{inc.zone}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{inc.reportedAt}</span>
                  </div>

                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {inc.title}
                  </h3>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className={`text-xs font-semibold ${statMeta.textClass}`}>
                    {statMeta.label}
                  </span>

                  {inc.status === IncidentStatus.OPEN && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateIncidentStatus(inc.id, IncidentStatus.INVESTIGATING)
                      }
                      className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Begin Investigation
                    </button>
                  )}

                  {inc.status !== IncidentStatus.RESOLVED && (
                    <button
                      type="button"
                      onClick={() => {
                        setResolvingId(isResolvingThis ? null : inc.id);
                        setResolutionText('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Resolve</span>
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                {inc.description}
              </p>

              <div className="text-xs text-slate-500 dark:text-slate-400">
                Assigned Officer:{' '}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {inc.assignedGuardName}
                </span>
              </div>

              {/* Photo Evidence Strip */}
              {inc.photoEvidence && inc.photoEvidence.length > 0 && (
                <div className="pt-1">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                    Attached Photo Evidence ({inc.photoEvidence.length})
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {inc.photoEvidence.map((photo) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setPreviewPhoto(photo)}
                        className="group relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        <img
                          src={photo.dataUrl}
                          alt={photo.name}
                          className="h-20 w-28 object-cover"
                        />
                        <span className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/40 transition-colors flex items-center justify-center">
                          <Eye className="h-4 w-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {inc.resolutionNote && (
                <div className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg px-3 py-2">
                  <span className="font-medium">Resolution Note: </span>
                  {inc.resolutionNote}
                </div>
              )}

              {isResolvingThis && (
                <div className="pt-2 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={resolutionText}
                    onChange={(e) => setResolutionText(e.target.value)}
                    placeholder="Enter resolution summary (e.g., Gate secured and re-locked)..."
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateIncidentStatus(
                          inc.id,
                          IncidentStatus.RESOLVED,
                          resolutionText.trim() || 'Resolved and verified by supervisor.'
                        );
                        setResolvingId(null);
                      }}
                      className="px-3.5 py-2 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
                    >
                      Confirm Resolution
                    </button>
                    <button
                      type="button"
                      onClick={() => setResolvingId(null)}
                      className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}

        {filtered.length === 0 && (
          <div className="py-12 px-4 text-center space-y-3">
            <ShieldAlert className="h-8 w-8 mx-auto text-slate-400" />
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No matching incident reports
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Adjust filters or log a new incident report with photo evidence.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenLogIncident}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Log Incident</span>
            </button>
          </div>
        )}
      </div>

      {/* Photo Evidence Lightbox */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs"
          onClick={() => setPreviewPhoto(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Photo evidence ${previewPhoto.name}`}
        >
          <div
            className="relative max-w-3xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                {previewPhoto.name}{' '}
                <span className="font-mono text-slate-500 ml-2">
                  {previewPhoto.sizeLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="Close photo preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-slate-950 flex items-center justify-center p-2">
              <img
                src={previewPhoto.dataUrl}
                alt={previewPhoto.name}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
