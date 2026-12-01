import { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  LogOut,
  Plus,
  Search,
  Truck,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  SiteConfig,
  VisitorPurpose,
  VisitorRecord,
  VisitorStatus,
} from '../types';

interface VisitorsViewProps {
  site: SiteConfig;
  visitors: VisitorRecord[];
  onAddVisitor: (
    visitor: Omit<VisitorRecord, 'id' | 'checkedInAt' | 'status'>
  ) => void;
  onCheckOutVisitor: (visitorId: string) => void;
  onDenyVisitor: (visitorId: string, reason?: string) => void;
}

export function VisitorsView({
  site,
  visitors,
  onAddVisitor,
  onCheckOutVisitor,
  onDenyVisitor,
}: VisitorsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VisitorStatus>('ALL');
  const [purposeFilter, setPurposeFilter] = useState<string>('ALL');
  const [isCheckInModalOpen, setIsCheckInModalOpen] = useState(false);

  // New visitor draft state
  const [visitorName, setVisitorName] = useState('');
  const [company, setCompany] = useState('');
  const [purpose, setPurpose] = useState<VisitorPurpose>('delivery');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [badgeNumber, setBadgeNumber] = useState('');
  const [hostPerson, setHostPerson] = useState('');
  const [notes, setNotes] = useState('');

  const siteVisitors = useMemo(
    () => visitors.filter((v) => v.siteId === site.id),
    [visitors, site.id]
  );

  const filteredVisitors = useMemo(() => {
    return siteVisitors.filter((v) => {
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
      if (purposeFilter !== 'ALL' && v.purpose !== purposeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = v.visitorName.toLowerCase().includes(q);
        const matchCompany = v.company.toLowerCase().includes(q);
        const matchPlate = v.vehiclePlate?.toLowerCase().includes(q) ?? false;
        const matchBadge = v.badgeNumber.toLowerCase().includes(q);
        const matchHost = v.hostPerson.toLowerCase().includes(q);
        if (!matchName && !matchCompany && !matchPlate && !matchBadge && !matchHost) {
          return false;
        }
      }
      return true;
    });
  }, [siteVisitors, statusFilter, purposeFilter, searchQuery]);

  const onSiteCount = siteVisitors.filter((v) => v.status === 'ON_SITE').length;
  const deliveriesCount = siteVisitors.filter((v) => v.purpose === 'delivery').length;
  const contractorsCount = siteVisitors.filter((v) => v.purpose === 'contractor').length;

  const handleOpenCheckInModal = () => {
    // Generate clean auto-badge ID
    const randomBadgeNum = Math.floor(100 + Math.random() * 900);
    setBadgeNumber(`V-${randomBadgeNum}`);
    setVisitorName('');
    setCompany('');
    setVehiclePlate('');
    setHostPerson('');
    setNotes('');
    setPurpose('delivery');
    setIsCheckInModalOpen(true);
  };

  const handleCreateVisitor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitorName.trim() || !company.trim()) return;

    onAddVisitor({
      siteId: site.id,
      visitorName: visitorName.trim(),
      company: company.trim(),
      purpose,
      vehiclePlate: vehiclePlate.trim() || undefined,
      badgeNumber: badgeNumber.trim() || `V-${Math.floor(100 + Math.random() * 900)}`,
      hostPerson: hostPerson.trim() || 'Facility Gatehouse',
      notes: notes.trim() || undefined,
    });

    setIsCheckInModalOpen(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'Visitor ID',
      'Name',
      'Company',
      'Purpose',
      'Vehicle Plate',
      'Badge Number',
      'Host Tenant',
      'Reception Confirmed By',
      'Checked In',
      'Checked Out',
      'Status',
      'Notes',
    ];
    const rows = filteredVisitors.map((v) => [
      v.id,
      `"${v.visitorName.replace(/"/g, '""')}"`,
      `"${v.company.replace(/"/g, '""')}"`,
      v.purpose,
      `"${v.vehiclePlate || 'N/A'}"`,
      v.badgeNumber,
      `"${v.hostPerson.replace(/"/g, '""')}"`,
      `"${(v.receptionContactName || 'Not recorded').replace(/"/g, '""')}"`,
      v.checkedInAt,
      v.checkedOutAt || 'N/A',
      v.status,
      `"${(v.notes || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `watchpost-visitors-${site.id}-${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
            <span>On Site Now</span>
            <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-display mt-1 text-slate-900 dark:text-slate-100 tabular-nums">
            {onSiteCount}
          </div>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
            Active gatehouse passes
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
            <span>Inbound Deliveries</span>
            <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="text-2xl font-bold font-display mt-1 text-slate-900 dark:text-slate-100 tabular-nums">
            {deliveriesCount}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Freight & courier trucks
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
            <span>Contractors & Trades</span>
            <Building2 className="h-4 w-4 text-purple-600 dark:text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-display mt-1 text-slate-900 dark:text-slate-100 tabular-nums">
            {contractorsCount}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Maintenance & service crews
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
            <span>Total Logged</span>
            <UserCheck className="h-4 w-4 text-slate-600 dark:text-slate-300" />
          </div>
          <div className="text-2xl font-bold font-display mt-1 text-slate-900 dark:text-slate-100 tabular-nums">
            {siteVisitors.length}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Facility shift traffic
          </p>
        </div>
      </div>

      {/* Control Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-xs">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search visitor, company, plate, badge #..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | VisitorStatus)}
              className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">All Statuses</option>
              <option value="ON_SITE">On Site Now</option>
              <option value="CHECKED_OUT">Checked Out</option>
              <option value="DENIED_ENTRY">Denied Entry</option>
            </select>

            <select
              value={purposeFilter}
              onChange={(e) => setPurposeFilter(e.target.value)}
              className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">All Purposes</option>
              <option value="delivery">Deliveries</option>
              <option value="contractor">Contractors</option>
              <option value="client_guest">Guests</option>
              <option value="maintenance">Maintenance</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCheckInModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Gate Check-In</span>
          </button>
        </div>
      </div>

      {/* Visitor Table List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-medium">
              <tr>
                <th className="py-2.5 px-4">Visitor / Company</th>
                <th className="py-2.5 px-4">Purpose</th>
                <th className="py-2.5 px-4">Vehicle & Badge</th>
                <th className="py-2.5 px-4">Host Contact</th>
                <th className="py-2.5 px-4">Check-In / Out</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredVisitors.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No visitor logs found matching the filter criteria.
                  </td>
                </tr>
              ) : (
                filteredVisitors.map((v) => {
                  const isOnSite = v.status === 'ON_SITE';
                  return (
                    <tr
                      key={v.id}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {v.visitorName}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 text-[11px]">
                          {v.company}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {v.purpose}
                        </span>
                      </td>

                      <td className="py-3 px-4 font-mono text-[11px]">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {v.vehiclePlate || 'Pedestrian'}
                        </div>
                        <div className="text-slate-400 text-[10px]">
                          Badge: {v.badgeNumber}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <span className="text-slate-700 dark:text-slate-300">
                          {v.hostPerson}
                        </span>
                        {v.receptionContactName && <div className="text-[10px] text-slate-400">Reception: {v.receptionContactName}</div>}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1 text-slate-700 dark:text-slate-300">
                          <Clock className="h-3 w-3 text-slate-400" />
                          <span>In: {v.checkedInAt}</span>
                        </div>
                        {v.checkedOutAt && (
                          <div className="text-[11px] text-slate-500">
                            Out: {v.checkedOutAt}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {isOnSite ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                            <span>On Site</span>
                          </span>
                        ) : v.status === 'CHECKED_OUT' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                            <CheckCircle2 className="h-3 w-3 text-slate-400" />
                            <span>Checked Out</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-100 text-red-800 dark:bg-red-950/80 dark:text-red-300">
                            <XCircle className="h-3 w-3 text-red-600" />
                            <span>Denied</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        {isOnSite && (
                          <button
                            type="button"
                            onClick={() => onCheckOutVisitor(v.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <LogOut className="h-3 w-3" />
                            <span>Check Out</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Check In Modal */}
      {isCheckInModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
        >
          <div className="relative w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-5 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <h3 className="font-display font-semibold text-sm">
                Gatehouse Visitor & Vehicle Check-In
              </h3>
              <button
                type="button"
                onClick={() => setIsCheckInModalOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateVisitor} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Visitor Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={visitorName}
                    onChange={(e) => setVisitorName(e.target.value)}
                    placeholder="e.g. John Miller"
                    className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Company / Organization *
                  </label>
                  <input
                    type="text"
                    required
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="e.g. FedEx / Otis Elevator"
                    className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Purpose of Visit
                  </label>
                  <select
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value as VisitorPurpose)}
                    className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="delivery">Freight / Delivery</option>
                    <option value="contractor">Contractor Work</option>
                    <option value="client_guest">Client / Visitor</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="inspection">Safety Inspection</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Vehicle Plate / Make
                  </label>
                  <input
                    type="text"
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value)}
                    placeholder="e.g. 7XYZ892 (Semi)"
                    className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Badge Number Issued
                  </label>
                  <input
                    type="text"
                    required
                    value={badgeNumber}
                    onChange={(e) => setBadgeNumber(e.target.value)}
                    placeholder="e.g. V-102"
                    className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Host Contact / Department
                </label>
                <input
                  type="text"
                  value={hostPerson}
                  onChange={(e) => setHostPerson(e.target.value)}
                  placeholder="e.g. Warehouse Dock 4 / Operations Manager"
                  className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pass Orders & Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Authorized for Warehouse B only. Hard hat & safety vest required."
                  className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCheckInModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm"
                >
                  Check In & Issue Badge
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
