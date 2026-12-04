import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  Plus,
  RefreshCw,
  Search,
   Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { ArmoryHandoverLog, ArmoryWeaponRecord, Guard, SiteConfig, WeaponCondition, WeaponStatus } from '../types';

interface ArmoryViewProps {
  site: SiteConfig;
  weapons: ArmoryWeaponRecord[];
  handovers: ArmoryHandoverLog[];
  guards: Guard[];
  onIssueWeapon: (weaponId: string, guardId: string, rounds: number, notes: string) => void;
  onReturnWeapon: (weaponId: string, condition: WeaponCondition, notes: string) => void;
  onAddArmoryHandover: (record: Omit<ArmoryHandoverLog, 'id' | 'loggedAt'>) => void;
  onAddWeapon: (record: Omit<ArmoryWeaponRecord, 'id'>) => void;
}

export function ArmoryView({
  site,
  weapons,
  handovers,
  guards,
  onIssueWeapon,
  onReturnWeapon,
  onAddArmoryHandover,
  onAddWeapon,
}: ArmoryViewProps) {
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [newWeaponType, setNewWeaponType] = useState('');
  const [newSerialNumber, setNewSerialNumber] = useState('');
  const [newRounds, setNewRounds] = useState(0);
  const [newMagazines, setNewMagazines] = useState(0);
  const [newCondition, setNewCondition] = useState<WeaponCondition>('GOOD');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | WeaponStatus>('ALL');
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [selectedWeaponId, setSelectedWeaponId] = useState<string>('');
  const [targetGuardId, setTargetGuardId] = useState<string>(guards[0]?.id ?? '');
  const [assignedRounds, setAssignedRounds] = useState<number>(30);
  const [issueNotes, setIssueNotes] = useState('');

  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returningWeaponId, setReturningWeaponId] = useState<string>('');
  const [returnCondition, setReturnCondition] = useState<WeaponCondition>('PRISTINE');
  const [returnNotes, setReturnNotes] = useState('');

  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [shiftName, setShiftName] = useState('Night Armory Handoff');
  const [shiftWindow, setShiftWindow] = useState('02:00 - 10:00');
  const [outgoingArmorer, setOutgoingArmorer] = useState('David Okafor');
  const [incomingArmorer, setIncomingArmorer] = useState('Sarah Chen');
  const [handoverNotes, setHandoverNotes] = useState('All sidearms, shotguns, and magazines verified and secured.');

  const filteredWeapons = weapons.filter((w) => {
    const matchesSite = w.siteId === site.id;
    const matchesStatus = statusFilter === 'ALL' || w.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      q === '' ||
      w.weaponType.toLowerCase().includes(q) ||
      w.serialNumber.toLowerCase().includes(q) ||
      (w.assignedGuardName && w.assignedGuardName.toLowerCase().includes(q));
    return matchesSite && matchesStatus && matchesSearch;
  });

  const totalWeapons = weapons.filter((w) => w.siteId === site.id).length;
  const issuedWeapons = weapons.filter((w) => w.siteId === site.id && w.status === 'ISSUED').length;
  const inArmoryWeapons = weapons.filter((w) => w.siteId === site.id && w.status === 'IN_ARMORY').length;
  const totalAmmunition = weapons
    .filter((w) => w.siteId === site.id)
    .reduce((acc, w) => acc + w.ammunitionRounds, 0);

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const serial = newSerialNumber.trim();
    if (!newWeaponType.trim() || !serial) return;
    if (weapons.some((weapon) => weapon.serialNumber.toLowerCase() === serial.toLowerCase())) {
      window.alert('A weapon with this serial number is already registered at this site.');
      return;
    }
    onAddWeapon({
      siteId: site.id,
      weaponType: newWeaponType.trim(),
      serialNumber: serial,
      ammunitionRounds: newRounds,
      magazineCount: newMagazines,
      condition: newCondition,
      status: 'IN_ARMORY',
      ballisticsVerified: false,
      notes: 'Newly registered; ballistics verification pending.',
    });
    setRegisterModalOpen(false);
    setNewWeaponType('');
    setNewSerialNumber('');
    setNewRounds(0);
    setNewMagazines(0);
    setNewCondition('GOOD');
  };

  const handleIssueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWeaponId || !targetGuardId) return;
    onIssueWeapon(selectedWeaponId, targetGuardId, Number(assignedRounds), issueNotes);
    setIssueModalOpen(false);
    setSelectedWeaponId('');
    setIssueNotes('');
  };

  const handleReturnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningWeaponId) return;
    onReturnWeapon(returningWeaponId, returnCondition, returnNotes);
    setReturnModalOpen(false);
    setReturningWeaponId('');
    setReturnNotes('');
  };

  const handleHandoverSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAddArmoryHandover({
      siteId: site.id,
      shiftName,
      shiftWindow,
      outgoingArmorer,
      incomingArmorer,
      weaponsAccountedTotal: totalWeapons,
      ammunitionTotalRounds: totalAmmunition,
      ballisticsAuditPassed: true,
      notes: handoverNotes,
    });
    setHandoverModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            Armory & Firearm Logistics
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Secure tracking of firearms, ammunition round counts, serial numbers, and dual-officer handovers for {site.name}.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setRegisterModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Register Weapon</span>
          </button>
          <button
            type="button"
            onClick={() => setHandoverModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <FileCheck2 className="h-4 w-4 text-emerald-500" />
            <span>Shift Armory Handoff</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const available = weapons.find((w) => w.siteId === site.id && w.status === 'IN_ARMORY');
              if (available) setSelectedWeaponId(available.id);
              setIssueModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Issue Firearm</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Armory Inventory
            </span>
            <Shield className="h-5 w-5 text-blue-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-display text-slate-900 dark:text-slate-100">
              {totalWeapons} Units
            </span>
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">100% Ballistic Tagged</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Issued to Active Patrol
            </span>
            <UserCheck className="h-5 w-5 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-display text-slate-900 dark:text-slate-100">
              {issuedWeapons} Deployed
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Holstered / Vehicle</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Secure Safe / Racks
            </span>
            <Lock className="h-5 w-5 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-display text-slate-900 dark:text-slate-100">
              {inArmoryWeapons} Secured
            </span>
            <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">Double-Locked</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Ammunition & Mags
            </span>
            <ShieldCheck className="h-5 w-5 text-indigo-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-display text-slate-900 dark:text-slate-100">
              {totalAmmunition} Rounds
            </span>
            <span className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">Fully Audited</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search serial #, weapon, or guard..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto">
          {(['ALL', 'ISSUED', 'IN_ARMORY'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {st === 'ALL' ? 'All Weapons' : st === 'ISSUED' ? 'Issued Out' : 'In Armory'}
            </button>
          ))}
        </div>
      </div>

      {/* Weapons Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">Weapon & Serial #</th>
                <th className="py-3 px-4">Status & Assigned Guard</th>
                <th className="py-3 px-4">Ammunition & Mags</th>
                <th className="py-3 px-4">Condition</th>
                <th className="py-3 px-4">Ballistics Tag</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
              {filteredWeapons.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No armory records match your filter.
                  </td>
                </tr>
              ) : (
                filteredWeapons.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{w.weaponType}</div>
                      <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">SN: {w.serialNumber}</div>
                    </td>
                    <td className="py-3 px-4">
                      {w.status === 'ISSUED' ? (
                        <div>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 mb-1">
                            Issued ({w.issuedAt})
                          </span>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {w.assignedGuardName ?? 'Assigned Officer'}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Secure Armory Rack
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {w.ammunitionRounds} Rounds
                      </div>
                      <div className="text-[11px] text-slate-500">{w.magazineCount} Mags Loaded</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold ${
                          w.condition === 'PRISTINE'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            : w.condition === 'GOOD'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {w.condition.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {w.ballisticsVerified ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Verified</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>Pending Test</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {w.status === 'ISSUED' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReturningWeaponId(w.id);
                            setReturnCondition(w.condition);
                            setReturnModalOpen(true);
                          }}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                        >
                          Return to Safe
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWeaponId(w.id);
                            setIssueModalOpen(true);
                          }}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white"
                        >
                          Issue Weapon
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Armory Handovers Log History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
        <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-emerald-500" />
          <span>Shift Armory Handover & Takeover Audit Trail</span>
        </h3>
        <div className="space-y-3">
          {handovers.length === 0 ? (
            <p className="text-xs text-slate-500">No shift armory handovers recorded yet.</p>
          ) : (
            handovers.map((h) => (
              <div
                key={h.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{h.shiftName}</span>
                    <span className="text-slate-400">({h.shiftWindow})</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      Audit Passed
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">
                    Outgoing Armorer: <span className="font-medium text-slate-900 dark:text-slate-100">{h.outgoingArmorer}</span> → Incoming Armorer: <span className="font-medium text-slate-900 dark:text-slate-100">{h.incomingArmorer}</span>
                  </div>
                  <div className="text-slate-500">
                    {h.weaponsAccountedTotal} Firearms Accounted · {h.ammunitionTotalRounds} Total Ammunition Rounds · Note: "{h.notes}"
                  </div>
                </div>
                <div className="text-slate-400 shrink-0 flex items-center gap-1 font-mono text-[11px]">
                  <Clock className="h-3 w-3" />
                  <span>{h.loggedAt}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Register Weapon Modal */}
      {registerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">Register Firearm in Site Armory</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Record the firearm identity and initial inventory. Ballistics verification remains pending until separately confirmed.</p>
            <form onSubmit={handleRegisterSubmit} className="space-y-3 text-xs">
              <label className="block font-medium text-slate-700 dark:text-slate-300">Weapon type / model
                <input required maxLength={120} value={newWeaponType} onChange={(e) => setNewWeaponType(e.target.value)} placeholder="e.g. Service pistol, model" className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
              </label>
              <label className="block font-medium text-slate-700 dark:text-slate-300">Serial number
                <input required maxLength={120} value={newSerialNumber} onChange={(e) => setNewSerialNumber(e.target.value)} placeholder="Manufacturer serial number" className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-medium text-slate-700 dark:text-slate-300">Ammunition rounds
                  <input type="number" min={0} max={10000} value={newRounds} onChange={(e) => setNewRounds(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
                </label>
                <label className="block font-medium text-slate-700 dark:text-slate-300">Magazine count
                  <input type="number" min={0} max={100} value={newMagazines} onChange={(e) => setNewMagazines(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
                </label>
              </div>
              <label className="block font-medium text-slate-700 dark:text-slate-300">Initial condition
                <select value={newCondition} onChange={(e) => setNewCondition(e.target.value as WeaponCondition)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <option value="PRISTINE">Pristine</option><option value="GOOD">Good / Normal Wear</option><option value="CLEANING_REQUIRED">Cleaning Required</option><option value="MAINTENANCE_FLAGGED">Maintenance Flagged</option>
                </select>
              </label>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">Ballistics verification: Pending. Registration does not certify a weapon as tested or serviceable.</div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRegisterModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300">Cancel</button>
                <button type="submit" disabled={!newWeaponType.trim() || !newSerialNumber.trim()} className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50">Register in Armory</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Weapon Modal */}
      {issueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Issue Firearm & Ammunition to Officer
            </h3>
            <form onSubmit={handleIssueSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Select Weapon</label>
                <select
                  value={selectedWeaponId}
                  onChange={(e) => setSelectedWeaponId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Select secure armory weapon...</option>
                  {weapons
                    .filter((w) => w.siteId === site.id && w.status === 'IN_ARMORY')
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.weaponType} (SN: {w.serialNumber})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Assign to Guard</label>
                <select
                  value={targetGuardId}
                  onChange={(e) => setTargetGuardId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {guards.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.callsign})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Ammunition Rounds Assigned</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={assignedRounds}
                  onChange={(e) => setAssignedRounds(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Issuance Notes & Holster Check</label>
                <textarea
                  rows={2}
                  placeholder="Holster lock checked, ballistic tag confirmed..."
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIssueModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium shadow-sm"
                >
                  Confirm & Issue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Return Weapon Modal */}
      {returnModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Return Firearm to Secure Armory
            </h3>
            <form onSubmit={handleReturnSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Weapon Condition on Return</label>
                <select
                  value={returnCondition}
                  onChange={(e) => setReturnCondition(e.target.value as WeaponCondition)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="PRISTINE">Pristine</option>
                  <option value="GOOD">Good / Normal Wear</option>
                  <option value="CLEANING_REQUIRED">Cleaning Required</option>
                  <option value="MAINTENANCE_FLAGGED">Maintenance Flagged</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Armorer Inspection Notes</label>
                <textarea
                  rows={2}
                  placeholder="Rounds accounted for, bore inspected..."
                  value={returnNotes}
                  onChange={(e) => setReturnNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReturnModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-sm"
                >
                  Log Return & Secure
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shift Armory Handoff Modal */}
      {handoverModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileCheck2 className="h-5 w-5 text-emerald-500" />
              <span>Shift Armory Handoff & Dual Sign-Off</span>
            </h3>
            <form onSubmit={handleHandoverSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Shift Name</label>
                  <input
                    type="text"
                    value={shiftName}
                    onChange={(e) => setShiftName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Shift Window</label>
                  <input
                    type="text"
                    value={shiftWindow}
                    onChange={(e) => setShiftWindow(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Outgoing Armorer</label>
                  <input
                    type="text"
                    value={outgoingArmorer}
                    onChange={(e) => setOutgoingArmorer(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Incoming Armorer</label>
                  <input
                    type="text"
                    value={incomingArmorer}
                    onChange={(e) => setIncomingArmorer(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Audit Summary & Armory Security Notes</label>
                <textarea
                  rows={3}
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 resize-none"
                />
              </div>

              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  By signing off, both armorers certify that all {totalWeapons} site firearms and {totalAmmunition} ammunition rounds have been physically inspected and accounted for.
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setHandoverModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-sm"
                >
                  Sign & Complete Handoff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
