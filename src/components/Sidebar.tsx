import {
  Activity,
  BellRing,
  Building2,
  CalendarClock,
  CarFront,
  CheckSquare,
  ClipboardCheck,
  Cloud,
  DoorOpen,
  FileBarChart2,
  LogOut,
  MapPin,
  Moon,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { NavTab, SiteConfig, SiteId } from '../types';

interface SidebarProps {
  sites: SiteConfig[];
  activeSiteId: SiteId;
  onSelectSite: (siteId: SiteId) => void;
  onOpenManageSites: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  openIncidentCount: number;
  activeAlertCount: number;
  overdueCount: number;
  isSimulating: boolean;
  onToggleSimulation: () => void;
  onResetDemo: () => void;
  allowDemoReset?: boolean;
  isAuthenticated?: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  operatorEmail?: string | null;
  operatorName?: string | null;
  onSignOut: () => void;
  onSiteVisitorCount?: number;
  onOpenCloudSync?: () => void;
}

export function Sidebar({
  sites,
  activeSiteId,
  onSelectSite,
  onOpenManageSites,
  activeTab,
  onSelectTab,
  openIncidentCount,
  activeAlertCount,
  overdueCount,
  isSimulating,
  onToggleSimulation,
  onResetDemo,
  allowDemoReset = true,
  isAuthenticated = false,
  isDark,
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
  operatorEmail,
  operatorName,
  onSignOut,
  onSiteVisitorCount = 0,
  onOpenCloudSync,
}: SidebarProps) {
  const navItems: {
    id: NavTab;
    label: string;
    icon: typeof Activity;
    count?: number;
  }[] = [
    { id: 'live', label: 'Live Operations', icon: Activity },
    { id: 'roster', label: 'Guard Roster', icon: Users, count: overdueCount > 0 ? overdueCount : undefined },
    { id: 'checkpoints', label: 'Checkpoints', icon: CheckSquare },
    { id: 'alerts', label: 'Push Alerts', icon: BellRing, count: activeAlertCount > 0 ? activeAlertCount : undefined },
    { id: 'incidents', label: 'Incident Log', icon: ShieldAlert, count: openIncidentCount > 0 ? openIncidentCount : undefined },
    { id: 'visitors', label: 'Visitor & Gate Log', icon: UserCheck, count: onSiteVisitorCount > 0 ? onSiteVisitorCount : undefined },
    { id: 'vehicles', label: 'Vehicle Management', icon: CarFront },
    { id: 'gatehouse', label: 'Entrance Gatehouse', icon: DoorOpen },
    { id: 'armory', label: 'Armory & Firearms', icon: Shield },
    { id: 'passdown', label: 'Pass-Down Log', icon: ClipboardCheck },
    { id: 'shifts', label: 'Shift Schedule', icon: CalendarClock },
    { id: 'reports', label: 'Reports & DAR', icon: FileBarChart2 },
    ...(isAuthenticated ? [{ id: 'organisation' as NavTab, label: 'Organisation', icon: Building2 }] : []),
    ...(isAuthenticated ? [{ id: 'control-room' as NavTab, label: 'Control Room', icon: Radio }] : []),
  ];

  const activeSite = sites.find((s) => s.id === activeSiteId) ?? sites[0];

  const content = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 w-[252px]">
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin">
        {/* Brand Header */}
        <div className="flex items-center justify-between h-14 px-5 border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
            Watchpost
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Site Selector */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="site-selector"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Monitored Facility
            </label>
            <button
              type="button"
              onClick={onOpenManageSites}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Edit Sites
            </button>
          </div>
          <div className="relative">
            <select
              id="site-selector"
              value={activeSiteId}
              onChange={(e) => onSelectSite(e.target.value as SiteId)}
              className="w-full appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 pr-8 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            >
              {sites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
            <MapPin className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
            {activeSite?.address ?? 'No site selected'}
          </p>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 space-y-1" aria-label="Primary sections">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive
                        ? 'text-slate-200'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Sidebar Controls Footer */}
      <div className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
        {!isAuthenticated && (
          <button
            type="button"
            onClick={onToggleSimulation}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <span className="flex items-center gap-2">
              {isSimulating ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isSimulating ? 'Pause Live Patrols' : 'Resume Live Patrols'}</span>
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <span className="flex items-center gap-2">
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
          </span>
        </button>

        {allowDemoReset && (
          <button
            type="button"
            onClick={onResetDemo}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors whitespace-nowrap"
          >
            <span className="flex items-center gap-2">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Shift Data</span>
            </span>
          </button>
        )}

        <div className="pt-2 mt-1 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 px-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
              {operatorName || 'Operator'}
            </p>
            {operatorEmail && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {operatorEmail}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-slate-800 transition-colors shrink-0"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="print:hidden hidden lg:block shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="print:hidden fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
