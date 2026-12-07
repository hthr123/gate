import { CloudCheck, Menu, Plus, QrCode, Radio } from 'lucide-react';
import { NavTab } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  siteName: string;
  activeTab: NavTab;
  wandMode?: boolean;
  onOpenMobileMenu: () => void;
  onOpenCheckInModal: () => void;
  onOpenIncidentModal: () => void;
  onOpenScannerModal?: () => void;
  onOpenCloudSync?: () => void;
}

const TAB_LABELS: Record<NavTab, string> = {
  live: 'Live Operations',
  roster: 'Guard Roster',
  checkpoints: 'Checkpoints & Tours',
  visitors: 'Gatehouse & Visitor Access',
  vehicles: 'Vehicle Management',
  gatehouse: 'Entrance Gatehouse',
  armory: 'Armory & Firearm Logistics',
  passdown: 'Shift Pass-Down Log',
  alerts: 'Push Alerts & Sensors',
  incidents: 'Incident Log',
  shifts: 'Shift Schedule',
  reports: 'Daily Patrol Reports (DAR)',
  organisation: 'Organisation Management',
};

export function TopBar({
  siteName,
  activeTab,
  wandMode = false,
  onOpenMobileMenu,
  onOpenCheckInModal,
  onOpenIncidentModal,
  onOpenScannerModal,
  onOpenCloudSync,
}: TopBarProps) {
  return (
    <header className="print:hidden sticky top-0 z-30 h-14 flex items-center justify-between gap-4 px-4 sm:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-medium text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
            {siteName}
          </span>
          <span className="text-slate-400 dark:text-slate-600 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-display font-semibold text-slate-900 dark:text-slate-50 truncate">
            {wandMode && activeTab === 'live' ? 'Patrol Operations' : TAB_LABELS[activeTab]}
          </h1>
        </nav>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <PWAInstallButton compact />

        {onOpenCloudSync && (
          <button
            type="button"
            onClick={onOpenCloudSync}
            title="Auto-saved to local browser storage & Firebase cloud. Click to manage backups."
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors whitespace-nowrap"
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <CloudCheck className="h-3.5 w-3.5" />
            <span>Saved</span>
          </button>
        )}

        {onOpenScannerModal && (
          <button
            type="button"
            onClick={onOpenScannerModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Scan Checkpoint</span>
            <span className="md:hidden">Scan QR</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenCheckInModal}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Radio className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{wandMode ? 'Guard Clock-In' : 'Radio Check-In'}</span>
          <span className="sm:hidden">Check-In</span>
        </button>

        <button
          type="button"
          onClick={onOpenIncidentModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Log Incident</span>
        </button>
      </div>
    </header>
  );
}
