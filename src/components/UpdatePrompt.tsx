import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';

/**
 * Registers the service worker in "prompt" mode: unlike the old
 * `registerType: 'autoUpdate'` behavior, a new version is downloaded in the
 * background but never silently swaps itself in and reloads the page out
 * from under whoever is using it (a dispatcher mid-incident-report, a guard
 * mid-clock-out, etc). Instead this shows a small dismissible banner and only
 * reloads when the person clicks it.
 */
export function UpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateSW, setUpdateSW] = useState<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    const update = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
      },
    });
    setUpdateSW(() => update);
  }, []);

  if (!needRefresh) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] max-w-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-4 flex items-start gap-3">
      <RefreshCw className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
      <div className="flex-1 space-y-2">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
          A new version of Watchpost is available
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Finish what you&apos;re doing, then reload to update. Nothing changes until you click Reload.
        </p>
        <button
          type="button"
          onClick={() => updateSW?.(true)}
          className="text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5"
        >
          Reload now
        </button>
      </div>
      <button
        type="button"
        aria-label="Dismiss update notice"
        onClick={() => setNeedRefresh(false)}
        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
