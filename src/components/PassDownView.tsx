import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  FileCheck2,
  Key,
  Plus,
  Radio,
  Shield,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { Guard, PassDownLogRecord, SiteConfig } from '../types';

interface PassDownViewProps {
  site: SiteConfig;
  guards: Guard[];
  passDownLogs: PassDownLogRecord[];
  onAddPassDown: (record: Omit<PassDownLogRecord, 'id' | 'loggedAt'>) => void;
}

export function PassDownView({
  site,
  guards,
  passDownLogs,
  onAddPassDown,
}: PassDownViewProps) {
  const [shiftName, setShiftName] = useState('Night Shift Handoff');
  const [shiftWindow, setShiftWindow] = useState('22:00 - 06:00 → 06:00 - 14:00');
  const [outgoingGuardId, setOutgoingGuardId] = useState<string>(
    guards[0]?.id ?? ''
  );
  const [incomingGuardId, setIncomingGuardId] = useState<string>(
    guards[1]?.id ?? (guards[0]?.id ?? '')
  );

  const [keysAccountedFor, setKeysAccountedFor] = useState(true);
  const [radiosAccountedFor, setRadiosAccountedFor] = useState(true);
  const [equipmentNotes, setEquipmentNotes] = useState(
    'All Motorola radios docked in charger bank. Key sets verified in wall lockbox. Flashlights fully charged.'
  );
  const [mileage, setMileage] = useState<string>('14850');
  const [openHazards, setOpenHazards] = useState(
    'Exterior yard lighting pole #4 ballast flickering. North Gate 2 rail spur padlocked.'
  );

  const [standingOrders, setStandingOrders] = useState<string[]>([
    'Hourly physical patrol of dry warehouse dock bays.',
    'Log and badge all contractor and freight vehicles at Gatehouse.',
    'Verify cold storage annex refrigeration temperature readouts every 2 hours.',
    'Ensure all emergency perimeter exit fire doors remain unlatched from interior.',
  ]);
  const [newOrderInput, setNewOrderInput] = useState('');

  const siteLogs = useMemo(
    () => passDownLogs.filter((l) => l.siteId === site.id),
    [passDownLogs, site.id]
  );

  const outgoingGuard = guards.find((g) => g.id === outgoingGuardId) || guards[0];
  const incomingGuard = guards.find((g) => g.id === incomingGuardId) || guards[1] || guards[0];

  const handleAddStandingOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrderInput.trim()) return;
    setStandingOrders((prev) => [...prev, newOrderInput.trim()]);
    setNewOrderInput('');
  };

  const handleRemoveStandingOrder = (index: number) => {
    setStandingOrders((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAcknowledgeHandoff = () => {
    if (!outgoingGuard || !incomingGuard) return;

    onAddPassDown({
      siteId: site.id,
      shiftWindow,
      shiftName,
      outgoingGuardName: outgoingGuard.name,
      outgoingGuardCallsign: outgoingGuard.callsign,
      incomingGuardName: incomingGuard.name,
      incomingGuardCallsign: incomingGuard.callsign,
      keysAccountedFor,
      radiosAccountedFor,
      equipmentNotes: equipmentNotes.trim(),
      patrolVehicleMileage: mileage ? Number(mileage) : undefined,
      standingOrders,
      openHazards: openHazards.trim(),
      acknowledged: true,
    });
  };

  return (
    <div className="space-y-5">
      {/* Active Shift Handoff Editor Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                Shift Pass-Down & Handoff Log
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {site.name} · Equipment verification, post orders, and relief guard sign-off
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAcknowledgeHandoff}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition-colors"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Sign & Record Handoff</span>
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Shift Details & Guard Handoff Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shift Designation
              </label>
              <input
                type="text"
                value={shiftName}
                onChange={(e) => setShiftName(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Handoff Window
              </label>
              <input
                type="text"
                value={shiftWindow}
                onChange={(e) => setShiftWindow(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Outgoing Officer (Off-Going)
              </label>
              <select
                value={outgoingGuardId}
                onChange={(e) => setOutgoingGuardId(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              >
                {guards.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.callsign} — {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Incoming Relief Officer (On-Coming)
              </label>
              <select
                value={incomingGuardId}
                onChange={(e) => setIncomingGuardId(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              >
                {guards.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.callsign} — {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Equipment & Key Inventory Check Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Key className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Master Keys Audit
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setKeysAccountedFor((v) => !v)}
                  className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                    keysAccountedFor
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                  }`}
                >
                  {keysAccountedFor ? 'All Present' : 'Discrepancy'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-2">
                All physical facility override keys, padlock rings, and gate fobs audited.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Radio className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Comms & Bodycams
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRadiosAccountedFor((v) => !v)}
                  className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                    radiosAccountedFor
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                  }`}
                >
                  {radiosAccountedFor ? 'All Charged' : 'Check Radio Bank'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-2">
                All handheld radios docked on charger, channel 1 patrol test confirmed.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Vehicle Patrol Mileage
                </span>
                <input
                  type="number"
                  value={mileage}
                  onChange={(e) => setMileage(e.target.value)}
                  className="w-24 text-right text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-slate-900 dark:text-slate-100"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-2">
                Patrol golf cart / truck odometer reading at end of patrol shift.
              </p>
            </div>
          </div>

          {/* Standing Post Orders Checklist */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Active Standing Post Orders & Directives
              </h3>
              <span className="text-[11px] text-slate-500">
                {standingOrders.length} Directives for incoming shift
              </span>
            </div>

            <div className="space-y-1.5 mb-3">
              {standingOrders.map((order, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 text-xs text-slate-800 dark:text-slate-200"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 font-bold">
                      #{idx + 1}
                    </span>
                    <span>{order}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveStandingOrder(idx)}
                    className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddStandingOrder} className="flex gap-2">
              <input
                type="text"
                value={newOrderInput}
                onChange={(e) => setNewOrderInput(e.target.value)}
                placeholder="Add special standing order (e.g. Check server room AC readout at 04:00)..."
                className="flex-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-white hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Order</span>
              </button>
            </form>
          </div>

          {/* Open Facility Hazards / Maintenance Advisories */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Equipment Handover Notes
              </label>
              <textarea
                rows={3}
                value={equipmentNotes}
                onChange={(e) => setEquipmentNotes(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Open Site Hazards & Discrepancies
              </label>
              <textarea
                rows={3}
                value={openHazards}
                onChange={(e) => setOpenHazards(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Historical Pass-Down Logs Archive */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between">
          <h3 className="font-display font-semibold text-xs text-slate-900 dark:text-slate-100">
            Recorded Shift Handoff Archives ({siteLogs.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Chronological audit trail
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {siteLogs.map((log) => (
            <div key={log.id} className="p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                    {log.id}
                  </span>
                  <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                    {log.shiftName}
                  </span>
                  <span className="text-xs text-slate-500">({log.shiftWindow})</span>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  <span>Logged at {log.loggedAt}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  Outgoing: <strong className="text-slate-800 dark:text-slate-200">{log.outgoingGuardCallsign} ({log.outgoingGuardName})</strong>
                </span>
                <span>→</span>
                <span>
                  Incoming: <strong className="text-slate-800 dark:text-slate-200">{log.incomingGuardCallsign} ({log.incomingGuardName})</strong>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <Check className="h-3 w-3" />
                  <span>Keys & Radios Verified</span>
                </span>
                {typeof log.patrolVehicleMileage === 'number' && (
                  <span className="font-mono text-[11px]">
                    Vehicle: {log.patrolVehicleMileage} mi
                  </span>
                )}
              </div>

              {log.openHazards && (
                <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 text-xs text-amber-900 dark:text-amber-200">
                  <strong>Open Advisory:</strong> {log.openHazards}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
