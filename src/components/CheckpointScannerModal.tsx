import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Crosshair,
  MapPin,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  Checkpoint,
  CheckpointInspectionItem,
  CheckpointScanSubmission,
  Guard,
  SiteConfig,
} from '../types';

interface CheckpointScannerModalProps {
  site: SiteConfig;
  checkpoints: Checkpoint[];
  guards: Guard[];
  preselectedCheckpointId?: string | null;
  onScanComplete: (submission: CheckpointScanSubmission) => void;
  onClose: () => void;
}

const DEFAULT_CHECKLIST: CheckpointInspectionItem[] = [
  { id: 'item-1', label: 'Emergency exit push-bar unblocked and operational', passed: true },
  { id: 'item-2', label: 'Fire extinguisher pressure gauge green & inspection tag valid', passed: true },
  { id: 'item-3', label: 'Perimeter windows, locks, and dock doors latched securely', passed: true },
  { id: 'item-4', label: 'No water pooling, chemical leaks, or tripping hazards observed', passed: true },
];

export function CheckpointScannerModal({
  site,
  checkpoints,
  guards,
  preselectedCheckpointId,
  onScanComplete,
  onClose,
}: CheckpointScannerModalProps) {
  const [selectedCpId, setSelectedCpId] = useState<string>(
    preselectedCheckpointId || (checkpoints[0]?.id ?? '')
  );
  const [selectedGuardId, setSelectedGuardId] = useState<string>(
    guards.find((g) => g.status === 'ON_PATROL')?.id || (guards[0]?.id ?? '')
  );

  const [checklist, setChecklist] =
    useState<CheckpointInspectionItem[]>(DEFAULT_CHECKLIST);
  const [inspectionNotes, setInspectionNotes] = useState<string>('');
  const [isScanningSim, setIsScanningSim] = useState<boolean>(false);
  const [simulatedCameraActive, setSimulatedCameraActive] =
    useState<boolean>(true);

  // Simulated device GPS distance to checkpoint
  const selectedCheckpoint = useMemo(
    () => checkpoints.find((cp) => cp.id === selectedCpId) || checkpoints[0],
    [checkpoints, selectedCpId]
  );

  const selectedGuard = useMemo(
    () => guards.find((g) => g.id === selectedGuardId) || guards[0],
    [guards, selectedGuardId]
  );

  // Calculate distance in SVG canvas units as proxy for physical distance
  const calculatedDistanceMeters = useMemo(() => {
    if (!selectedCheckpoint || !selectedGuard) return 12;
    const dx = selectedCheckpoint.x - selectedGuard.position.x;
    const dy = selectedCheckpoint.y - selectedGuard.position.y;
    const distPx = Math.sqrt(dx * dx + dy * dy);
    // 1px approx 0.3 meters on this facility scale
    return Math.max(4, Math.round(distPx * 0.28));
  }, [selectedCheckpoint, selectedGuard]);

  const isGpsVerified = calculatedDistanceMeters <= 50;

  const handleToggleChecklistItem = (id: string) => {
    setChecklist((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, passed: !item.passed } : item
      )
    );
  };

  const handleSubmitScan = () => {
    if (!selectedCheckpoint || !selectedGuard) return;

    setIsScanningSim(true);
    setTimeout(() => {
      onScanComplete({
        checkpointId: selectedCheckpoint.id,
        guardId: selectedGuard.id,
        guardName: selectedGuard.name,
        guardCallsign: selectedGuard.callsign,
        scannedAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        gpsVerified: isGpsVerified,
        distanceMeters: calculatedDistanceMeters,
        checklist,
        notes: inspectionNotes.trim() || undefined,
      });
      setIsScanningSim(false);
      onClose();
    }, 450);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
    >
      <div className="relative w-full max-w-xl flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl text-slate-900 dark:text-slate-100 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <QrCode className="h-4 w-4" />
            </div>
            <div>
              <h2 id="scanner-modal-title" className="font-display text-sm font-semibold">
                Mobile QR Checkpoint Verification
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Anti-spoof GPS validation & guarded task inspection
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Target Checkpoint & Guard Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Active Checkpoint Placard
              </label>
              <select
                value={selectedCpId}
                onChange={(e) => setSelectedCpId(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              >
                {checkpoints.map((cp) => (
                  <option key={cp.id} value={cp.id}>
                    {cp.code} · {cp.label} ({cp.zone})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Scanning Officer / Phone
              </label>
              <select
                value={selectedGuardId}
                onChange={(e) => setSelectedGuardId(e.target.value)}
                className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600"
              >
                {guards.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.callsign} — {g.name} ({g.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Viewfinder Camera Simulation */}
          <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 text-center">
            <div className="relative h-44 sm:h-48 w-full flex flex-col items-center justify-center">
              {/* Scan Reticle */}
              <div className="relative w-36 h-36 border-2 border-emerald-500/80 rounded-lg flex items-center justify-center animate-pulse">
                <div className="absolute -top-1 -left-1 w-3 h-3 border-t-2 border-l-2 border-emerald-400" />
                <div className="absolute -top-1 -right-1 w-3 h-3 border-t-2 border-r-2 border-emerald-400" />
                <div className="absolute -bottom-1 -left-1 w-3 h-3 border-b-2 border-l-2 border-emerald-400" />
                <div className="absolute -bottom-1 -right-1 w-3 h-3 border-b-2 border-r-2 border-emerald-400" />
                <div className="w-full h-0.5 bg-emerald-400/60 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                <QrCode className="h-16 w-16 text-emerald-400/40" />
              </div>

              <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/60 text-emerald-400 text-[10px] font-mono">
                <Camera className="h-3 w-3 animate-spin" />
                <span>CAMERA SENSOR ACTIVE</span>
              </div>

              <div className="absolute bottom-2 text-center">
                <span className="font-mono text-xs font-semibold text-white drop-shadow-md">
                  QR TOKEN: wp-{site.id}-{selectedCheckpoint?.code}
                </span>
              </div>
            </div>
          </div>

          {/* Anti-Spoofing GPS Verification Card */}
          <div
            className={`p-3.5 rounded-xl border transition-colors ${
              isGpsVerified
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                {isGpsVerified ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <div>
                  <h4 className="text-xs font-semibold">
                    {isGpsVerified
                      ? 'GPS Proximity Verified (Within Geofence)'
                      : 'Geofence Proximity Warning (>50m)'}
                  </h4>
                  <p className="text-[11px] opacity-80">
                    {isGpsVerified
                      ? `Guard ${selectedGuard?.callsign} is ${calculatedDistanceMeters}m from checkpoint. Physical presence confirmed.`
                      : `Guard position is ${calculatedDistanceMeters}m away from checkpoint coordinates. Scan will be logged with spoof flag.`}
                  </p>
                </div>
              </div>

              <span className="font-mono text-xs font-bold shrink-0">
                {calculatedDistanceMeters}m away
              </span>
            </div>
          </div>

          {/* Checkpoint Inspection Action Checklist */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Checkpoint Task Inspection Checklist
              </h4>
              <span className="text-[11px] text-slate-500">
                {checklist.filter((c) => c.passed).length}/{checklist.length} Passed
              </span>
            </div>

            <div className="space-y-2">
              {checklist.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleToggleChecklistItem(item.id)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-lg border text-left text-xs transition-colors ${
                    item.passed
                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 text-slate-800 dark:text-slate-200'
                      : 'border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 text-red-800 dark:text-red-200'
                  }`}
                >
                  <span className="flex-1 pr-2">{item.label}</span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                      item.passed
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                        : 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-300'
                    }`}
                  >
                    {item.passed ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Pass</span>
                      </>
                    ) : (
                      <>
                        <X className="h-3 w-3" />
                        <span>Fail</span>
                      </>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Quick Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Field Observations / Patrol Notes (Optional)
            </label>
            <input
              type="text"
              value={inspectionNotes}
              onChange={(e) => setInspectionNotes(e.target.value)}
              placeholder="e.g. Clean & secure, custodial crew on floor, dock door #2 locked"
              className="w-full text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSubmitScan}
            disabled={isScanningSim}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-sm"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{isScanningSim ? 'Recording Scan...' : 'Confirm Verified Scan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
