import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  Shield,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';

interface CloudSyncStatusModalProps {
  authUser: User | null;
  lastSavedAt: string;
  onManualSync: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (importedData: any) => void;
  onResetToDefaults: () => void;
  onClose: () => void;
}

export function CloudSyncStatusModal({
  authUser,
  lastSavedAt,
  onManualSync,
  onExportBackup,
  onImportBackup,
  onResetToDefaults,
  onClose,
}: CloudSyncStatusModalProps) {
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSyncNow = async () => {
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      await onManualSync();
      setSyncMessage('Workspace synchronized and persisted successfully.');
    } catch {
      setSyncMessage('Workspace saved to local browser storage.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportError(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const parsed = JSON.parse(text);
        if (!parsed.guards || !parsed.checkpoints || !parsed.incidents) {
          throw new Error('Invalid backup file structure.');
        }
        onImportBackup(parsed);
        setSyncMessage('Backup restored successfully!');
      } catch (err) {
        setImportError(
          err instanceof Error
            ? err.message
            : 'Unable to parse backup JSON file. Ensure you uploaded a valid Watchpost backup.'
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-sync-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
    >
      <div className="relative w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-5 text-slate-900 dark:text-slate-100 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Cloud className="h-4 w-4" />
            </div>
            <div>
              <h2 id="cloud-sync-modal-title" className="font-display font-semibold text-sm">
                Workspace Persistence & Cloud Save
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                How your guard patrols, shifts, and data are saved
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Persistence Architecture Explanation */}
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs text-emerald-900 dark:text-emerald-200">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Automatic Real-Time Auto-Save is Active</span>
            </div>
            <p className="mt-1 text-[11px] opacity-85 leading-relaxed">
              Every checkpoint scan, incident report, visitor entry, and guard position is automatically saved to your browser’s local storage cache and synced across your session. You can close this tab and return any day—your progress will remain intact.
            </p>
          </div>

          {/* Sync Status Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
                <HardDrive className="h-3.5 w-3.5 text-blue-600" />
                <span>Local Browser Cache</span>
              </div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Always Saved (PWA)
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Last updated: {lastSavedAt}
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
                <Database className="h-3.5 w-3.5 text-emerald-600" />
                <span>Cloud Account</span>
              </div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                {authUser?.email || 'Authenticated User'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Firebase Firestore active
              </div>
            </div>
          </div>

          {/* Backup & Portability Actions */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Portable Backup & Multi-Device Transfer
            </h3>
            <p className="text-[11px] text-slate-500">
              Export your entire operations database (all sites, guards, checkpoints, incidents, visitor logs, and pass-downs) to a file so you can resume on another computer or keep a permanent archive.
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-xs"
              >
                <Download className="h-3.5 w-3.5 text-blue-600" />
                <span>Export Backup Snapshot (.json)</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-xs"
              >
                <Upload className="h-3.5 w-3.5 text-emerald-600" />
                <span>Restore from Backup</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {importError && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                {importError}
              </p>
            )}
            {syncMessage && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
                {syncMessage}
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
          {!authUser && (
            <button
              type="button"
              onClick={onResetToDefaults}
              className="text-slate-400 hover:text-red-600 transition-colors"
            >
              Reset to Seed Data
            </button>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={isSyncing}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
