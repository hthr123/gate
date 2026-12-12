import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, ClipboardList, LogOut, ShieldCheck } from 'lucide-react';
import { GuardAttendance, SupervisorRosterLink } from './RosterAttendance';
import { CardReaderProvisioning } from './CardReaderProvisioning';
import { SupervisorIncidentPhotos } from './SupervisorIncidentPhotos';
import type { Guard, IncidentPhoto } from '../types';
import { VehiclesView } from './VehiclesView';
import { SecureCheckpointScannerModal } from './SecureCheckpointScannerModal';
import { auth } from '../lib/firebase';
import { usePresenceHeartbeat } from '../hooks/usePresenceHeartbeat';
import { OperatorPresencePanel } from './OperatorPresencePanel';
import { OperatorPerformanceView } from './OperatorPerformanceView';
import { IncidentSeverity, IncidentStatus, type ActivityLogEntry, type PushAlert, type ShiftAssignment, type Checkpoint, type CheckpointScanSubmission, type Incident, type PassDownLogRecord, type SiteConfig } from '../types';

export interface AssignedGuardSite {
  companyId: number;
  sitePk: number;
  siteId: string;
  name: string;
  address: string;
  timezoneLabel: string;
  role: 'guard' | 'site_supervisor';
}
interface Props {
  actorUid: string;
  assignedSite: AssignedGuardSite;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onSignOut?: () => void;
  onSwitchSite?: () => void;
}
type PatrolVisit = { shiftId: string; checkpointId: string; verifiedAt: string };
type Workspace = { guards?: Guard[]; sites?: Record<string, SiteConfig>; checkpoints?: Checkpoint[]; incidents?: Incident[]; passDownLogs?: PassDownLogRecord[]; shifts?: ShiftAssignment[]; pushAlerts?: PushAlert[]; activity?: ActivityLogEntry[] };
const makeId = () => 'INC-' + crypto.randomUUID();

export function AssignedGuardPortal({ actorUid, assignedSite, authedFetch, onSignOut, onSwitchSite }: Props) {
  const base = '/api/ops/organisations/' + assignedSite.companyId + '/sites/' + assignedSite.sitePk;
  usePresenceHeartbeat(authedFetch, base);
  const [vehicleRegisterOpen, setVehicleRegisterOpen] = useState(false);
  const [site, setSite] = useState<SiteConfig | null>(null);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [patrolVisits, setPatrolVisits] = useState<PatrolVisit[]>([]);
  const [shifts, setShifts] = useState<ShiftAssignment[]>([]);
  const [roster, setRoster] = useState<Guard[]>([]);
  const [alerts, setAlerts] = useState<PushAlert[]>([]);
  const [escalations, setEscalations] = useState<ActivityLogEntry[]>([]);
  const [acknowledgingAlert, setAcknowledgingAlert] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState('');
  const [syncWarning, setSyncWarning] = useState('');
  const refreshSequence = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [incidentTitle, setIncidentTitle] = useState('');
  const [incidentZone, setIncidentZone] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>(IncidentSeverity.MEDIUM);
  const [description, setDescription] = useState('');
  const [incidentPhotos, setIncidentPhotos] = useState<IncidentPhoto[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const queueKey = 'watchpost.incidents.v1:' + JSON.stringify([actorUid, assignedSite.companyId, assignedSite.sitePk]);
  const [queuedCount, setQueuedCount] = useState(0);
  const [rejectedReports, setRejectedReports] = useState<Incident[]>([]);
  const rejectionKey = queueKey + ':rejected';
  const [queueWarning, setQueueWarning] = useState('');
  const uploading = useRef(false);
  const [notice, setNotice] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [passDowns, setPassDowns] = useState<PassDownLogRecord[]>([]);
  const [shiftName, setShiftName] = useState('Night');
  const [shiftWindow, setShiftWindow] = useState('');
  const [outgoingName, setOutgoingName] = useState('');
  const [outgoingCallsign, setOutgoingCallsign] = useState('');
  const [incomingName, setIncomingName] = useState('');
  const [incomingCallsign, setIncomingCallsign] = useState('');
  const [keysAccounted, setKeysAccounted] = useState(false);
  const [radiosAccounted, setRadiosAccounted] = useState(false);
  const [equipmentNotes, setEquipmentNotes] = useState('');
  const [vehicleMileage, setVehicleMileage] = useState('');
  const [standingOrdersText, setStandingOrdersText] = useState('');
  const [openHazards, setOpenHazards] = useState('');
  const [savingPassDown, setSavingPassDown] = useState(false);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current;
    const response = await authedFetch(base + '/workspace');
    const data = await response.json() as { workspace?: Workspace; patrolVisits?: PatrolVisit[]; error?: string };
    if (!response.ok || !data.workspace) throw new Error(data.error || 'Unable to load assigned site.');
    const workspace = data.workspace;
    const resolvedSite = workspace.sites?.[assignedSite.siteId];
    if (!resolvedSite) throw new Error('The assigned site configuration is unavailable.');
    if (sequence !== refreshSequence.current) return;
    setSyncWarning('');
    setSite(resolvedSite);
    setRoster((workspace.guards ?? []).filter(g=>g.siteId===assignedSite.siteId));
    setCheckpoints(workspace.checkpoints ?? []);
    setIncidents(workspace.incidents ?? []);
    setPassDowns(workspace.passDownLogs ?? []);
    setPatrolVisits(data.patrolVisits ?? []);
    setShifts((workspace.shifts ?? []).filter(item => item.siteId === assignedSite.siteId));
    setAlerts((workspace.pushAlerts ?? []).filter(alert => alert.status === 'ACTIVE'));
    setEscalations((workspace.activity ?? []).filter(event =>
      event.type === 'ALERT' && event.id.startsWith('alert-escalation:')).slice(0, 10));
    setRefreshedAt(new Date().toISOString());
  }, [authedFetch, base, assignedSite.siteId]);

  useEffect(() => {
    let active = true;
    void refresh().catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Unable to load patrol workspace.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (assignedSite.role !== 'site_supervisor') return;
    let active = true;
    let pending = false;
    const sync = async () => {
      if (!active || pending || document.visibilityState !== 'visible') return;
      if (!navigator.onLine) { setSyncWarning('Offline — showing last loaded site records.'); return; }
      pending = true;
      try { await refresh(); }
      catch { if (active) setSyncWarning('Automatic sync failed — showing last loaded site records.'); }
      finally { pending = false; }
    };
    const timer = window.setInterval(() => void sync(), 30000);
    const resume = () => void sync();
    const offline = () => setSyncWarning('Offline — showing last loaded site records.');
    window.addEventListener('online', resume);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [assignedSite.role, refresh]);

  const scanQueueKey = queueKey.replace('watchpost.incidents.v1:', 'watchpost.checkpoint-scans.v1:');
  const [pendingScans, setPendingScans] = useState(0);
  const [scanWarning, setScanWarning] = useState('');
  const sendingScans = useRef(false);
  type PendingScan = Pick<CheckpointScanSubmission, 'checkpointId' | 'credential' | 'method'> & { scanId: string; scannedAt: string; rejection?: number };

  const readScans = useCallback((): PendingScan[] => {
    const records = JSON.parse(localStorage.getItem(scanQueueKey) || '[]');
    if (!Array.isArray(records)) throw new Error('Local checkpoint queue is invalid.');
    return records;
  }, [scanQueueKey]);

  const flushScans = useCallback(async () => {
    if (sendingScans.current || !navigator.onLine || auth.currentUser?.uid !== actorUid) return;
    sendingScans.current = true;
    let confirmed = false;
    try {
      for (const scan of readScans()) {
        if (auth.currentUser?.uid !== actorUid) return;
        if (scan.rejection) continue;
        const response = await authedFetch(base + '/checkpoints/' + encodeURIComponent(scan.checkpointId) + '/scan', {
          method: 'POST',
          body: JSON.stringify({ credential: scan.credential, method: scan.method, scanId: scan.scanId, scannedAt: scan.scannedAt }),
        });
        const rejected = [400, 403, 404, 422].includes(response.status);
        if (!response.ok && !rejected) throw new Error('Checkpoint scans are still queued. Upload will retry.');
        const remaining = readScans().filter(item => item.scanId !== scan.scanId);
        if (rejected) remaining.push({ ...scan, credential: '', rejection: response.status });
        localStorage.setItem(scanQueueKey, JSON.stringify(remaining));
        setPendingScans(remaining.filter(item => !item.rejection).length);
        confirmed ||= response.ok;
      }
      const rejectedCount = readScans().filter(scan => scan.rejection).length;
      setScanWarning(rejectedCount ? rejectedCount + ' checkpoint scan(s) rejected. Tell your supervisor and rescan with a current label if possible.' : '');
      if (confirmed) {
        setNotice('Checkpoint scan verified and recorded.');
        await refresh().catch(() => {});
      }
    } catch (error) {
      setScanWarning(error instanceof Error ? error.message : 'Checkpoint scans are still queued.');
    } finally {
      sendingScans.current = false;
    }
  }, [actorUid, authedFetch, base, readScans, refresh, scanQueueKey]);

  useEffect(() => {
    try {
      const scans = readScans();
      setPendingScans(scans.filter(scan => !scan.rejection).length);
      if (scans.some(scan => scan.rejection)) setScanWarning('Checkpoint scans were rejected. Tell your supervisor.');
    } catch {
      setScanWarning('Local checkpoint storage is unavailable.');
    }
    const retry = () => void flushScans();
    retry();
    window.addEventListener('online', retry);
    const timer = window.setInterval(retry, 30000);
    return () => {
      window.removeEventListener('online', retry);
      window.clearInterval(timer);
    };
  }, [flushScans, readScans]);

  const handleScan = useCallback(async (submission: CheckpointScanSubmission) => {
    if (auth.currentUser?.uid !== actorUid) throw new Error('Sign in as the assigned guard before scanning.');
    const records = readScans();
    const pending = records.filter(scan => !scan.rejection);
    if (pending.length >= 100) throw new Error('Checkpoint queue is full. Reconnect to upload pending scans.');
    const { checkpointId, credential, method } = submission;
    const scan = { checkpointId, credential, method, scanId: crypto.randomUUID(), scannedAt: new Date().toISOString() };
    localStorage.setItem(scanQueueKey, JSON.stringify([...pending, ...records.filter(item => item.rejection).slice(-100), scan]));
    setPendingScans(pending.length + 1);
    setNotice('Checkpoint scan saved on this device. Awaiting server verification.');
    setScannerOpen(false);
    await flushScans();
  }, [actorUid, flushScans, readScans, scanQueueKey]);

  const readQueue = useCallback((): Incident[] => {
    const raw = localStorage.getItem(queueKey);
    const records = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(records) || records.some(item => !item || item.siteId !== assignedSite.siteId || typeof item.id !== 'string')) throw new Error('Local incident queue is invalid.');
    return records;
  }, [queueKey, assignedSite.siteId]);

  const readRejected = useCallback((): string[] => {
    const value = JSON.parse(localStorage.getItem(rejectionKey) || '[]');
    if (!Array.isArray(value) || value.some(id => typeof id !== 'string')) throw new Error('Local rejection index is invalid.');
    return value;
  }, [rejectionKey]);

  const flushQueue = useCallback(async () => {
    if (uploading.current || !navigator.onLine || auth.currentUser?.uid !== actorUid) return;
    uploading.current = true;
    try {
      const rejected = new Set(readRejected());
      for (const incident of readQueue()) {
        if (auth.currentUser?.uid !== actorUid) return;
        if (rejected.has(incident.id)) continue;
        const response = await authedFetch(base + '/incidents', { method: 'POST', body: JSON.stringify({ incident }) });
        if ([400, 409, 413, 422].includes(response.status)) {
          rejected.add(incident.id);
          localStorage.setItem(rejectionKey, JSON.stringify([...rejected]));
          setRejectedReports(readQueue().filter(item => rejected.has(item.id)));
          continue;
        }
        if (!response.ok) throw new Error('Queued report not accepted (HTTP ' + response.status + '). Retained on this device.');
        const remaining = readQueue().filter(item => item.id !== incident.id);
        localStorage.setItem(queueKey, JSON.stringify(remaining));
        setQueuedCount(remaining.length);
      }
      setRejectedReports(readQueue().filter(item => rejected.has(item.id)));
      setQueueWarning(rejected.size ? 'Rejected reports are retained locally. Review them before retrying.' : '');
      await refresh().catch(() => {});
    } catch (e) { setQueueWarning(e instanceof Error ? e.message : 'Queued reports retained for retry.'); }
    finally { uploading.current = false; }
  }, [actorUid, readQueue, readRejected, rejectionKey, authedFetch, base, queueKey, refresh]);

  useEffect(() => {
    try { const records = readQueue(); setQueuedCount(records.length); setRejectedReports(records.filter(item => readRejected().includes(item.id))); } catch { setQueueWarning('Local incident storage unavailable.'); }
    const retry = () => { void flushQueue(); };
    retry();
    window.addEventListener('online', retry);
    const timer = window.setInterval(retry, 30000);
    return () => { window.removeEventListener('online', retry); window.clearInterval(timer); };
  }, [readQueue, readRejected, flushQueue]);

  const retryRejected = async (id: string) => {
    if (uploading.current || auth.currentUser?.uid !== actorUid) return;
    try {
      localStorage.setItem(rejectionKey, JSON.stringify(readRejected().filter(value => value !== id)));
      setRejectedReports(current => current.filter(item => item.id !== id));
      await flushQueue();
    } catch { setQueueWarning('Unable to update the local rejection index.'); }
  };

  const submitIncident = async (event: FormEvent) => {
    event.preventDefault();
    if (photoBusy || saving || !incidentTitle.trim() || !description.trim() || auth.currentUser?.uid !== actorUid) return;
    if (incidentTitle.trim().length > 240 || incidentZone.trim().length > 160 || description.trim().length > 12000) {
      setError('Incident title must be at most 240 characters, location 160 characters and description 12,000 characters. Shorten the report before saving.');
      return;
    }
    setSaving(true); setError(''); setNotice('');
    try {
      const incident: Incident = {
        id: makeId(), siteId: assignedSite.siteId, title: incidentTitle.trim(),
        zone: incidentZone.trim() || 'Unspecified', x: 0, y: 0, severity,
        status: IncidentStatus.OPEN, reportedAt: new Date().toISOString(), assignedGuardId: '',
        assignedGuardName: 'Reporting officer', description: description.trim(),
        photoEvidence: incidentPhotos,
      };
      const records = readQueue();
      if (records.length >= 100) throw new Error('Local incident queue is full. Synchronise existing reports first.');
      records.push(incident);
      localStorage.setItem(queueKey, JSON.stringify(records));
      setQueuedCount(records.length);
      setIncidentTitle(''); setIncidentZone(''); setSeverity(IncidentSeverity.MEDIUM); setDescription(''); setIncidentPhotos([]);
      setNotice('Incident saved on this device. Pending reports upload when connected.');
      await flushQueue();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save incident.'); }
    finally { setSaving(false); }
  };

  const acknowledgeAlert = async (alertId: string) => {
    if (assignedSite.role !== 'site_supervisor' || acknowledgingAlert !== null) return;
    setAcknowledgingAlert(alertId);
    setError('');
    try {
      const response = await authedFetch(base + '/alerts/' + encodeURIComponent(alertId) + '/acknowledge', {
        method: 'PATCH',
      });
      if (!response.ok) throw new Error('Unable to acknowledge this alert. Refresh the site and try again.');
      setAlerts(current => current.filter(alert => alert.id !== alertId));
      await refresh().catch(() => {});
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to acknowledge this alert.');
    } finally {
      setAcknowledgingAlert(null);
    }
  };

  const resolveIncident = async (incidentId: string) => {
    const resolutionNote = resolutionNotes[incidentId]?.trim();
    if (assignedSite.role !== 'site_supervisor' || !resolutionNote) return;
    setResolvingId(incidentId); setError(''); setNotice('');
    try {
      const response = await authedFetch(base + '/incidents/' + encodeURIComponent(incidentId) + '/resolve', {
        method: 'PATCH', body: JSON.stringify({ resolutionNote }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Incident could not be resolved.');
      setResolutionNotes((current) => ({ ...current, [incidentId]: '' }));
      await refresh();
      setNotice('Incident resolved and resolution recorded.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to resolve incident.'); }
    finally { setResolvingId(null); }
  };

  const submitPassDown = async (event: FormEvent) => {
    event.preventDefault();
    if (!shiftWindow.trim() || !outgoingName.trim() || !outgoingCallsign.trim() || !incomingName.trim() || !incomingCallsign.trim()) return;
    setSavingPassDown(true); setError(''); setNotice('');
    const record: PassDownLogRecord = {
      id: makeId().replace('INC-', 'PD-'), siteId: assignedSite.siteId, shiftName, shiftWindow: shiftWindow.trim(),
      outgoingGuardName: outgoingName.trim(), outgoingGuardCallsign: outgoingCallsign.trim(),
      incomingGuardName: incomingName.trim(), incomingGuardCallsign: incomingCallsign.trim(),
      keysAccountedFor: keysAccounted, radiosAccountedFor: radiosAccounted, equipmentNotes: equipmentNotes.trim(),
      patrolVehicleMileage: vehicleMileage.trim() ? Number(vehicleMileage) : undefined,
      standingOrders: standingOrdersText.split(String.fromCharCode(10)).map(line => line.trim()).filter(Boolean),
      openHazards: openHazards.trim(), acknowledged: false, loggedAt: new Date().toISOString(),
    };
    try {
      const response = await authedFetch(base + '/pass-downs', { method: 'POST', body: JSON.stringify({ record }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Shift handover could not be submitted.');
      setShiftWindow(''); setOutgoingName(''); setOutgoingCallsign(''); setIncomingName(''); setIncomingCallsign('');
      setEquipmentNotes(''); setVehicleMileage(''); setStandingOrdersText(''); setOpenHazards(''); setKeysAccounted(false); setRadiosAccounted(false);
      setNotice('Shift handover submitted for supervisor review.');
      await refresh().catch(() => setError('Handover saved, but the activity list could not be refreshed.'));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to submit shift handover.'); }
    finally { setSavingPassDown(false); }
  };

  const acknowledgePassDown = async (passDownId: string) => {
    if (assignedSite.role !== 'site_supervisor') return;
    setAcknowledgingId(passDownId); setError(''); setNotice('');
    try {
      const response = await authedFetch(base + '/pass-downs/' + encodeURIComponent(passDownId) + '/acknowledge', { method: 'POST' });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Handover acknowledgement failed.');
      await refresh(); setNotice('Handover acknowledged and recorded in the audit trail.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to acknowledge handover.'); }
    finally { setAcknowledgingId(null); }
  };

  const [clock, setClock] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 15000); return () => window.clearInterval(timer); }, []);
  const overdueCheckpoints = checkpoints.filter(c => c.lastVerifiedScanAt && c.intervalSec > 0 && clock - Date.parse(c.lastVerifiedScanAt) >= c.intervalSec * 1000);
  const unverifiedCheckpoints = checkpoints.filter(c => !c.lastVerifiedScanAt);
  const sortedPassDowns = useMemo(() => [...passDowns].sort((a,b) => String(b.loggedAt).localeCompare(String(a.loggedAt))).slice(0,12), [passDowns]);
  const sortedIncidents = useMemo(() => [...incidents].sort((a,b) => String(b.reportedAt).localeCompare(String(a.reportedAt))).slice(0,8), [incidents]);
  if (loading) return <div className="min-h-screen p-8 text-sm text-slate-500">Loading assigned Guard workspace…</div>;
  return <main className="min-h-screen bg-slate-50 p-4 dark:bg-slate-950 sm:p-6">
    <header className="mx-auto mb-6 flex max-w-3xl items-center justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-blue-600">Watchpost · {assignedSite.role === 'site_supervisor' ? 'Site Supervisor' : 'Guard'}</p><h1 className="text-2xl font-bold text-slate-900 dark:text-white">{assignedSite.name}</h1><p className="text-sm text-slate-500">{assignedSite.address}</p></div>
      <div className="flex gap-2">{onSwitchSite && <button type="button" onClick={onSwitchSite} className="rounded-lg border px-3 py-2 text-sm">Switch site</button>}<button type="button" onClick={onSignOut} className="rounded-lg border px-3 py-2 text-sm"><LogOut className="mr-1 inline h-4 w-4"/>Sign out</button></div>
    </header>
    <div className="mx-auto max-w-3xl space-y-5">
      {assignedSite.role === 'guard' && <GuardAttendance key={base + actorUid} actorUid={actorUid} base={base} fetch={authedFetch} />}
      {pendingScans > 0 && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{pendingScans} checkpoint scan(s) awaiting verification. <button type="button" className="underline" onClick={() => void flushScans()}>Retry upload</button></p>}
      {scanWarning && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{scanWarning}</p>}
      {queuedCount > 0 && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{queuedCount} incident report(s) awaiting server confirmation. Keep this device secure and do not clear browser storage.<button type="button" className="ml-2 underline" onClick={() => void flushQueue()}>Retry upload</button></div>}

      {assignedSite.role === 'site_supervisor' && <OperatorPresencePanel authedFetch={authedFetch} base={base} />}
      {assignedSite.role === 'site_supervisor' && <OperatorPerformanceView authedFetch={authedFetch} base={base} />}

      {assignedSite.role === 'site_supervisor' && (
        <section className="rounded-xl border p-4">
          <h2 className="font-semibold">Site alerts</h2>
          {alerts.length === 0 && <p className="text-sm text-slate-500">No active site alerts.</p>}
          <ul className="divide-y">
            {alerts.map(alert => (
              <li key={alert.id} className="py-3">
                <strong>{alert.severity} · {alert.title}</strong>
                <p className="text-sm">{alert.message}</p>
                <button type="button" disabled={acknowledgingAlert !== null}
                  className="mt-2 rounded-lg border px-3 py-2 text-sm disabled:opacity-50"
                  onClick={() => void acknowledgeAlert(alert.id)}>
                  {acknowledgingAlert === alert.id ? 'Saving…' : 'Acknowledge alert'}
                </button>
              </li>
            ))}
          </ul>
          {escalations.length > 0 && (
            <>
              <h3 className="mt-3 font-semibold">Recent escalations</h3>
              <ul className="divide-y text-sm">
                {escalations.map(event => (
                  <li key={event.id} className="py-2">
                    <time dateTime={event.timestamp}>{new Date(event.timestamp).toLocaleString()}</time>
                    <p>{event.message}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      {assignedSite.role === 'site_supervisor' && site && (
        <details className="rounded-xl border p-4"
          onToggle={event => setVehicleRegisterOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer font-semibold">Vehicle register</summary>
          {vehicleRegisterOpen && <VehiclesView site={site} authedFetch={authedFetch} assignedSiteBase={base} />}
        </details>
      )}
      {assignedSite.role === 'site_supervisor' && site && (
        <CardReaderProvisioning base={base} checkpoints={checkpoints} authedFetch={authedFetch} />
      )}
      {rejectedReports.length > 0 && <section className="rounded-xl border p-4 space-y-2"><h2 className="font-semibold">Reports requiring attention</h2><p className="text-sm">These reports are retained on this device. Automatic retries are paused. Contact a supervisor before retrying.</p>{rejectedReports.map(report => <details key={report.id} className="rounded-lg border p-2"><summary>{report.title}</summary><p className="whitespace-pre-wrap break-words text-sm">{report.description}</p><p className="text-xs">{report.id}</p><button type="button" className="underline text-sm" onClick={() => void retryRejected(report.id)}>Retry this report</button></details>)}</section>}
      {queueWarning && <p role="status" className="rounded-xl border p-3 text-sm">{queueWarning}</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {assignedSite.role === 'site_supervisor' && <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Shift command overview</h2><button type="button" onClick={() => { setError(''); void refresh().catch(() => setError('Refresh failed. Showing last loaded records.')); }} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
        <p className="mt-2 text-xs text-slate-500">Automatically refreshes every 30 seconds while visible and online. Not live tracking. {refreshedAt && 'Last loaded: ' + new Date(refreshedAt).toLocaleString()}</p>
        <SupervisorRosterLink key={base + actorUid} base={base} fetch={authedFetch} shifts={shifts} onSaved={refresh} />
        {syncWarning && <p role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">{syncWarning}</p>}
        {overdueCheckpoints.length > 0 && <p role="status" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">Patrol attention required: {overdueCheckpoints.length} overdue checkpoint(s). Confirm officer safety and investigate missed patrols.</p>}
        <div className="my-4 grid grid-cols-2 gap-3">
          {[
            ['Active shift assignments', shifts.filter(s => s.status === 'ACTIVE').length],
            ['Overdue verified checkpoints', overdueCheckpoints.length],
            ['Unresolved incidents', incidents.filter(i => i.status !== IncidentStatus.RESOLVED).length],
            ['Pending handovers', passDowns.filter(p => !p.acknowledged).length],
            ['No verified scan recorded', unverifiedCheckpoints.length],
          ].map(([label, count]) => <div key={label} className="rounded-xl border p-3"><p className="text-2xl font-bold">{count}</p><p className="text-xs text-slate-500">{label}</p></div>)}
        </div>
        <h3 className="mb-2 text-sm font-semibold">Active shift assignments</h3>
        {shifts.some(shift => shift.status === 'ACTIVE') ? <ul className="divide-y">
          {shifts.filter(shift => shift.status === 'ACTIVE').map(shift => {
            const guard = roster.find(item => item.id === shift.guardId);
            const route = site?.patrolRoutes.find(item => item.id === guard?.routeId);
            const required = [...new Set(route?.checkpointIds ?? [])];
            const visits = new Map(patrolVisits.filter(visit => visit.shiftId === shift.id)
              .map(visit => [visit.checkpointId, visit.verifiedAt]));
            return <li key={shift.id} className="py-3 text-sm">
              <strong>{shift.guardName}</strong> · {shift.callsign}
              <p className="text-xs text-slate-500">{shift.shiftName} · {shift.post} · {shift.window}</p>
              {!guard ? <p className="mt-2 text-xs text-amber-600">Guard record unavailable.</p> :
                !route ? <p className="mt-2 text-xs text-slate-500">No patrol route assigned.</p> :
                <div className="mt-2 rounded-lg border p-2">
                  <p className="font-medium">{route.name}</p>
                  {!required.length ? <p className="text-xs text-amber-600">No checkpoints assigned to this route.</p> :
                    !shift.assignmentId || !shift.startsAt || !shift.endsAt ? <p className="text-xs text-amber-600">Link a dated shift to a guard account to track individual visits.</p> :
                    <p className="text-xs text-slate-500">{required.filter(id => visits.has(id)).length} of {required.length} verified this shift</p>}
                  <ul className="mt-1 space-y-1">{required.map(id => {
                    const checkpoint = checkpoints.find(item => item.id === id);
                    const verifiedAt = visits.get(id);
                    return <li key={id} className="text-xs">
                      {checkpoint ? checkpoint.label + ' · ' + checkpoint.zone : 'Unavailable checkpoint: ' + id}
                      {verifiedAt ? ' · Verified ' + new Date(verifiedAt).toLocaleTimeString() :
                        shift.assignmentId && shift.startsAt && shift.endsAt ? ' · Awaiting verified scan' : ''}
                    </li>;
                  })}</ul>
                </div>}
            </li>;
          })}
        </ul> : <p className="text-sm text-slate-500">No active assignments returned.</p>}
        <h3 className="mb-2 mt-4 text-sm font-semibold">Overdue verified checkpoints</h3>
        {overdueCheckpoints.length ? <ul className="divide-y">{overdueCheckpoints.map(c => <li key={c.id} className="py-2 text-sm"><strong>{c.label}</strong> · {c.zone}<p className="text-xs text-slate-500">Last recorded officer: {c.lastGuardName || 'Unknown'}</p></li>)}</ul> : <p className="text-sm text-slate-500">No overdue checkpoints returned.</p>}
      </section>}
      <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-blue-600"/><h2 className="font-semibold">Patrol checkpoint</h2></div>
        <p className="mb-4 text-sm text-slate-500">Scan the provisioned NFC tag or QR label. Incident reporting is separate and does not depend on a checkpoint scan.</p>
        <div className="mb-4 text-sm text-slate-600 dark:text-slate-300">{checkpoints.length} configured checkpoint{checkpoints.length === 1 ? '' : 's'} at this site</div>
        <button type="button" disabled={!checkpoints.length} onClick={() => setScannerOpen(true)} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-40">Scan checkpoint</button>
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2"><ClipboardList className="h-5 w-5 text-blue-600"/><h2 className="font-semibold">Shift handover &amp; hazards</h2></div>
        <p className="mb-4 text-sm text-slate-500">Record keys, radios, equipment, standing orders and unresolved hazards at every shift change. A supervisor must acknowledge the handover.</p>
        <form onSubmit={submitPassDown} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select value={shiftName} onChange={e=>setShiftName(e.target.value)} className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"><option>Morning</option><option>Swing</option><option>Night</option></select>
            <input required maxLength={120} value={shiftWindow} onChange={e=>setShiftWindow(e.target.value)} placeholder="Shift window (e.g. 18:00–06:00)" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
            <input required maxLength={160} value={outgoingName} onChange={e=>setOutgoingName(e.target.value)} placeholder="Outgoing guard name" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
            <input required maxLength={40} value={outgoingCallsign} onChange={e=>setOutgoingCallsign(e.target.value)} placeholder="Outgoing callsign" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
            <input required maxLength={160} value={incomingName} onChange={e=>setIncomingName(e.target.value)} placeholder="Incoming guard name" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
            <input required maxLength={40} value={incomingCallsign} onChange={e=>setIncomingCallsign(e.target.value)} placeholder="Incoming callsign" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
          </div>
          <div className="flex flex-wrap gap-5 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={keysAccounted} onChange={e=>setKeysAccounted(e.target.checked)}/> Keys accounted for</label><label className="flex items-center gap-2"><input type="checkbox" checked={radiosAccounted} onChange={e=>setRadiosAccounted(e.target.checked)}/> Radios accounted for</label></div>
          <input inputMode="numeric" value={vehicleMileage} onChange={e=>setVehicleMileage(e.target.value.replace(/[^0-9]/g,""))} placeholder="Patrol vehicle mileage (optional)" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
          <textarea rows={2} maxLength={4000} value={equipmentNotes} onChange={e=>setEquipmentNotes(e.target.value)} placeholder="Equipment condition, shortages or defects…" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
          <textarea rows={2} maxLength={2500} value={standingOrdersText} onChange={e=>setStandingOrdersText(e.target.value)} placeholder="Standing orders (one per line)" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
          <textarea rows={3} maxLength={4000} value={openHazards} onChange={e=>setOpenHazards(e.target.value)} placeholder="Outstanding hazards, risks and controls still required…" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
          <button disabled={savingPassDown || !shiftWindow.trim() || !outgoingName.trim() || !outgoingCallsign.trim() || !incomingName.trim() || !incomingCallsign.trim()} className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-50">{savingPassDown ? "Submitting…" : "Submit shift handover"}</button>
        </form>
        <div className="mt-6 border-t pt-4 dark:border-slate-800"><h3 className="mb-3 text-sm font-semibold">Recent handovers</h3>
          {sortedPassDowns.length ? <ul className="divide-y dark:divide-slate-800">{sortedPassDowns.map(item=><li key={item.id} className="py-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{item.shiftName} · {item.shiftWindow}</strong><span className={item.acknowledged ? "rounded-full bg-emerald-100 px-2 py-1 text-xs text-emerald-800" : "rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800"}>{item.acknowledged ? "Acknowledged" : "Awaiting supervisor"}</span></div><p className="mt-1 text-xs text-slate-500">{item.outgoingGuardName} → {item.incomingGuardName} · {new Date(item.loggedAt).toLocaleString()}</p><p className="mt-2 text-sm">Keys: {item.keysAccountedFor ? "accounted for" : "NOT accounted for"} · Radios: {item.radiosAccountedFor ? "accounted for" : "NOT accounted for"}</p>{item.equipmentNotes && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Equipment: {item.equipmentNotes}</p>}{item.standingOrders.length>0 && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Orders: {item.standingOrders.join(" · ")}</p>}{item.openHazards && <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">Outstanding hazards: {item.openHazards}</p>}{assignedSite.role === "site_supervisor" && !item.acknowledged && <button type="button" disabled={acknowledgingId===item.id} onClick={()=>void acknowledgePassDown(item.id)} className="mt-3 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{acknowledgingId===item.id ? "Acknowledging…" : "Acknowledge handover"}</button>}</li>)}</ul> : <p className="text-sm text-slate-500">No shift handovers recorded for this site yet.</p>}
        </div>
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-amber-600"/><h2 className="font-semibold">Report an incident</h2></div>
        <form onSubmit={submitIncident} className="space-y-3">
          <input required maxLength={240} value={incidentTitle} onChange={e=>setIncidentTitle(e.target.value)} placeholder="Incident title" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input maxLength={160} value={incidentZone} onChange={e=>setIncidentZone(e.target.value)} placeholder="Location / zone" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
            <select value={severity} onChange={e=>setSeverity(e.target.value as IncidentSeverity)} className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"><option value="LOW">Low severity</option><option value="MEDIUM">Medium severity</option><option value="HIGH">High severity</option><option value="CRITICAL">Critical severity</option></select>
          </div>
          <textarea required maxLength={12000} rows={4} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Describe what happened, who or what is affected, and action already taken…" className="w-full rounded-lg border bg-transparent px-3 py-3 text-sm"/>
          <SupervisorIncidentPhotos photos={incidentPhotos} onChange={setIncidentPhotos} busy={photoBusy} onBusy={setPhotoBusy} disabled={saving}/>
          <button disabled={saving || photoBusy || !incidentTitle.trim() || !description.trim()} className="w-full rounded-xl bg-amber-600 px-4 py-3 font-semibold text-white disabled:opacity-50">{saving ? 'Submitting…' : 'Submit incident report'}</button>
        </form>
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2"><ClipboardList className="h-5 w-5 text-slate-500"/><h2 className="font-semibold">Recent site incidents</h2></div>
        {sortedIncidents.length ? <ul className="divide-y dark:divide-slate-800">{sortedIncidents.map(item=><li key={item.id} className="py-3"><div className="flex justify-between gap-3"><strong className="text-sm">{item.title}</strong><span className="text-xs text-slate-500">{item.status}</span></div><p className="mt-1 text-xs text-slate-500">{item.zone} · {item.severity} · {item.reportedAt}</p><p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{item.description}</p>{!!item.photoEvidence?.length && <div className="mt-2 grid grid-cols-2 gap-2">{item.photoEvidence.filter(photo=>/^data:image\/(jpeg|png|webp);base64,/i.test(photo.dataUrl)).map(photo=><img key={photo.id} src={photo.dataUrl} alt={photo.name} className="w-full rounded"/>)}</div>}{assignedSite.role === 'site_supervisor' && item.status !== IncidentStatus.RESOLVED && <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input value={resolutionNotes[item.id] ?? ''} onChange={e=>setResolutionNotes(current=>({...current,[item.id]:e.target.value}))} maxLength={4000} placeholder="Record resolution / action taken" className="min-w-0 flex-1 rounded-lg border bg-transparent px-3 py-2 text-sm"/><button type="button" disabled={resolvingId === item.id || !(resolutionNotes[item.id] ?? '').trim()} onClick={()=>void resolveIncident(item.id)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{resolvingId === item.id ? 'Saving…' : 'Resolve incident'}</button></div>}</li>)}</ul> : <p className="text-sm text-slate-500">No incident reports are available.</p>}
      </section>
    </div>
    {scannerOpen && site && <SecureCheckpointScannerModal site={site} checkpoints={checkpoints} guards={[]} onScanComplete={handleScan} onClose={()=>setScannerOpen(false)}/>}
  </main>;
}
