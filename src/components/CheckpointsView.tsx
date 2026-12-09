import { useState } from 'react';
import { CheckpointCredentialModal } from './CheckpointCredentialModal';
import { CheckCircle2, Search } from 'lucide-react';
import { CheckpointStatus, type Checkpoint, type SiteConfig } from '../types';
import {
  formatRelativeTime,
  getCheckpointStatusMeta,
} from '../utils/formatters';

interface CheckpointsViewProps {
  site: SiteConfig;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  demoMode: boolean;
  checkpoints: Checkpoint[];
  onManualScanCheckpoint: (checkpointId: string) => void;
  onOpenQrPrintModal: () => void;
  onOpenScannerModal: (checkpointId?: string) => void;
  onUpdateInterval: (checkpointId: string, intervalSec: number) => void;
}

type CheckpointFilter = 'ALL' | CheckpointStatus;

export function CheckpointsView({
  site,
  authedFetch,
  demoMode,
  checkpoints,
  onManualScanCheckpoint,
  onOpenQrPrintModal,
  onOpenScannerModal,
  onUpdateInterval,
}: CheckpointsViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CheckpointFilter>('ALL');
  const [credentialCheckpoint, setCredentialCheckpoint] = useState<Checkpoint | null>(null);

  const filtered = checkpoints.filter((cp) => {
    const matchesFilter = filter === 'ALL' || cp.status === filter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      q === '' ||
      cp.code.toLowerCase().includes(q) ||
      cp.label.toLowerCase().includes(q) ||
      cp.zone.toLowerCase().includes(q) ||
      cp.lastGuardName.toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  const tabs: { id: CheckpointFilter; label: string }[] = [
    { id: 'ALL', label: 'All Checkpoints' },
    { id: CheckpointStatus.VERIFIED, label: 'Verified' },
    { id: CheckpointStatus.DUE_SOON, label: 'Due Soon' },
    { id: CheckpointStatus.OVERDUE, label: 'Overdue' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Patrol Checkpoints · {site.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Printable QR placards, anti-spoof GPS verification, and patrol cadence
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter code, zone..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {demoMode && (
            <button
              type="button"
              onClick={onOpenQrPrintModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-xs"
            >
              <span>Demo QR Badges</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenScannerModal()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Mobile QR Scanner</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit">
        {tabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/50">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Location & Zone</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Last Scanning Guard</th>
                <th className="py-3 px-4 text-right">Last Scanned</th>
                <th className="py-3 px-4 text-right">Patrol Cadence</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filtered.map((cp) => {
                const meta = getCheckpointStatusMeta(cp.status);
                return (
                  <tr
                    key={cp.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {cp.code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {cp.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {cp.zone}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.textClass}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                          aria-hidden="true"
                        />
                        <span>{meta.label}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {cp.lastGuardName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatRelativeTime(cp.lastScannedSecAgo)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={1440}
                          value={Math.round(cp.intervalSec / 60)}
                          onChange={(e) => {
                            const minutes = Number(e.target.value);
                            if (!Number.isFinite(minutes) || minutes <= 0) return;
                            onUpdateInterval(cp.id, minutes * 60);
                          }}
                          aria-label={`Patrol cadence in minutes for ${cp.code}`}
                          className="w-14 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                        />
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          min
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!demoMode && (
                          <button
                            type="button"
                            onClick={() => setCredentialCheckpoint(cp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200 whitespace-nowrap"
                          >
                            Secure tag
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenScannerModal(cp.id)}
                          title="Open mobile QR scanner with GPS verification"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                        >
                          <span>Scan QR</span>
                        </button>
                        {demoMode && (
                          <button
                            type="button"
                            onClick={() => onManualScanCheckpoint(cp.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Demo Quick Scan</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No checkpoints match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {credentialCheckpoint && (
        <CheckpointCredentialModal
          site={site}
          checkpoint={credentialCheckpoint}
          authedFetch={authedFetch}
          onClose={() => setCredentialCheckpoint(null)}
        />
      )}
    </div>
  );
}
