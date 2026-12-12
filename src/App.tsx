import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AuthGate } from './components/AuthGate';
import { ArmoryView } from './components/ArmoryView';
import { CheckpointQrPrintModal } from './components/CheckpointQrPrintModal';
import { CheckpointScannerModal } from './components/CheckpointScannerModal';
import { SecureCheckpointScannerModal } from './components/SecureCheckpointScannerModal';
import { CheckpointsView } from './components/CheckpointsView';
import { CloudSyncStatusModal } from './components/CloudSyncStatusModal';
import { DispatchCheckInModal } from './components/DispatchCheckInModal';
import { GuardRosterView } from './components/GuardRosterView';
import { AcceptInviteView } from './components/AcceptInviteView';
import { GoogleMapsProvider } from './components/GoogleMapsProvider';
import { IncidentsView } from './components/IncidentsView';
import { LiveOperationsView } from './components/LiveOperationsView';
import {
  IncidentPrefill,
  LogIncidentModal,
} from './components/LogIncidentModal';
import { ManageSitesModal } from './components/ManageSitesModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OrganisationView } from './components/OrganisationView';
import { ControlRoomView } from './components/ControlRoomView';
import { PassDownView } from './components/PassDownView';
import { PushAlertBanner } from './components/PushAlertBanner';
import { PushAlertsView } from './components/PushAlertsView';
import { ReportsView } from './components/ReportsView';
import { ShiftsView } from './components/ShiftsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { VisitorsView } from './components/VisitorsView';
import { VehiclesView } from './components/VehiclesView';
import { GatehouseView } from './components/GatehouseView';
import { AssignedGatehousePortal, type AssignedGatehouseSite } from './components/AssignedGatehousePortal';
import { AssignedGuardPortal, type AssignedGuardSite } from './components/AssignedGuardPortal';
import { SupervisorIncidentPhotos } from './components/SupervisorIncidentPhotos';
import {
  INITIAL_ACTIVITY,
  INITIAL_ARMORY_HANDOVERS,
  INITIAL_ARMORY_WEAPONS,
  INITIAL_CHECKPOINTS,
  INITIAL_GUARDS,
  INITIAL_INCIDENTS,
  INITIAL_PASS_DOWNS,
  INITIAL_PUSH_ALERTS,
  INITIAL_SENSORS,
  INITIAL_SHIFTS,
  INITIAL_VISITORS,
  SITES,
} from './data/seedData';
import {
  auth,
  ensureUserDocuments,
  saveSiteBriefingToFirestore,
  saveUserWorkspacePrefs,
  subscribeSiteBriefings,
  subscribeUserWorkspacePrefs,
} from './lib/firebase';
import {
  ActivityLogEntry,
  ArmoryHandoverLog,
  ArmoryWeaponRecord,
  Checkpoint,
  CheckpointInspectionItem,
  CheckpointScanSubmission,
  CheckpointStatus,
  Guard,
  GuardStatus,
  Incident,
  IncidentPhoto,
  IncidentSeverity,
  IncidentStatus,
  NavTab,
  PassDownLogRecord,
  PushAlert,
  SensorNode,
  ShiftAssignment,
  ShiftStatus,
  SiteConfig,
  SiteId,
  SiteMapsBriefing,
  VisitorRecord,
  WeaponCondition,
} from './types';
import { notifyMapsQuotaExceeded } from './lib/googleMaps';
import { formatClockNow } from './utils/formatters';
import { isDemoPreviewEnabled } from './lib/demo-mode';

interface PersistedState {
  sites: Record<SiteId, SiteConfig>;
  activeSiteId: SiteId;
  guards: Guard[];
  checkpoints: Checkpoint[];
  incidents: Incident[];
  activity: ActivityLogEntry[];
  shifts: ShiftAssignment[];
  sensors: SensorNode[];
  pushAlerts: PushAlert[];
  visitors: VisitorRecord[];
  passDownLogs: PassDownLogRecord[];
  armoryWeapons: ArmoryWeaponRecord[];
  armoryHandovers: ArmoryHandoverLog[];
  isDark: boolean;
}

const STORAGE_KEY = 'watchpost_console_v1';
const SUPERVISOR_ONLY = typeof window !== 'undefined' && (/^\/supervisor(?:\/|$)/i.test(window.location.pathname));
const DEMO_MODE = !SUPERVISOR_ONLY && isDemoPreviewEnabled(
  import.meta.env.VITE_DEMO_MODE,
  typeof window === 'undefined' ? undefined : window.location.hostname
);

function getDefaultState(): PersistedState {
  return {
    sites: SITES,
    activeSiteId: 'northgate',
    guards: INITIAL_GUARDS,
    checkpoints: INITIAL_CHECKPOINTS,
    incidents: INITIAL_INCIDENTS,
    activity: INITIAL_ACTIVITY,
    shifts: INITIAL_SHIFTS,
    sensors: INITIAL_SENSORS,
    pushAlerts: INITIAL_PUSH_ALERTS,
    visitors: INITIAL_VISITORS,
    passDownLogs: INITIAL_PASS_DOWNS,
    armoryWeapons: INITIAL_ARMORY_WEAPONS,
    armoryHandovers: INITIAL_ARMORY_HANDOVERS,
    isDark: true,
  };
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed.guards && parsed.checkpoints && parsed.incidents) {
        return {
          sites: parsed.sites ?? SITES,
          activeSiteId: parsed.activeSiteId ?? 'northgate',
          guards: parsed.guards,
          checkpoints: parsed.checkpoints,
          incidents: parsed.incidents,
          activity: parsed.activity ?? INITIAL_ACTIVITY,
          shifts: parsed.shifts ?? INITIAL_SHIFTS,
          sensors: parsed.sensors ?? INITIAL_SENSORS,
          pushAlerts: parsed.pushAlerts ?? INITIAL_PUSH_ALERTS,
          visitors: parsed.visitors ?? INITIAL_VISITORS,
          passDownLogs: parsed.passDownLogs ?? INITIAL_PASS_DOWNS,
          armoryWeapons: parsed.armoryWeapons ?? INITIAL_ARMORY_WEAPONS,
          armoryHandovers: parsed.armoryHandovers ?? INITIAL_ARMORY_HANDOVERS,
          isDark: parsed.isDark ?? true,
        };
      }
    }
  } catch {
    // Fall back to default state if storage is unavailable or corrupted
  }
  return getDefaultState();
}

function SupervisorDemoDischarge({ officers, locations }: { officers: { id: string; name: string; callsign: string; departed: boolean }[]; locations: string[] }) {
  const weapons = INITIAL_ARMORY_WEAPONS.filter(w=>w.siteId==='northgate' && w.status==='ISSUED');
  type Discharge = {id:string;weaponId:string;officerId:string;officer:string;rounds:number;reason:string;location:string;at:string;before:number;after:number};
  const [records,setRecords] = useState<Discharge[]>([]);
  const [weaponId,setWeaponId] = useState('');
  const [officer,setOfficer] = useState('');
  const [rounds,setRounds] = useState('');
  const [reason,setReason] = useState('');
  const [location,setLocation] = useState('');
  const selected=weapons.find(w=>w.id===weaponId);
  const remaining=(id:string)=>Math.max(0,(weapons.find(w=>w.id===id)?.ammunitionRounds??0)-records.filter(r=>r.weaponId===id).reduce((sum,r)=>sum+r.rounds,0));
  const count=Number(rounds);
  const selectedOfficer=officers.find(g=>g.id===officer);
  const valid=!!selected && !!selectedOfficer && !!reason.trim() && locations.includes(location) && Number.isSafeInteger(count) && count>0 && count<=remaining(weaponId);
  return <section className="rounded-xl bg-slate-800 p-4 space-y-3"><h2 className="font-bold">Firearm discharge register</h2><p className="text-xs text-amber-300">Sample record only. For a real incident, prioritise safety and notify the control room and appropriate authorities. This demo sends no notifications.</p>
    <label className="block text-sm">Issued firearm inventory reference<select className="block w-full rounded bg-slate-900 p-2" value={weaponId} onChange={e=>{setWeaponId(e.target.value);setRounds('')}}><option value="">Select issued firearm</option>{weapons.map(w=><option value={w.id} key={w.id}>{w.id} — {remaining(w.id)} sample rounds on record</option>)}</select></label>
    <label className="block text-sm">Officer involved<select className="block w-full rounded bg-slate-900 p-2" value={officer} onChange={e=>setOfficer(e.target.value)}><option value="">Select officer from this shift</option>{officers.map(g=><option key={g.id} value={g.id}>{g.name} · {g.callsign}{g.departed?" (left shift)":""}</option>)}</select></label>
    <label className="block text-sm">Rounds discharged<input className="block w-full rounded bg-slate-900 p-2" type="number" inputMode="numeric" min={1} max={selected?remaining(selected.id):undefined} step={1} value={rounds} onChange={e=>setRounds(e.target.value)}/></label>
    {selected && <p className="text-sm">Recorded balance: {remaining(selected.id)} · Expected balance after discharge: {Number.isSafeInteger(count)&&count>0&&count<=remaining(selected.id)?remaining(selected.id)-count:'—'}</p>}
    <label className="block text-sm">Incident location<select className="block w-full rounded bg-slate-900 p-2" value={location} onChange={e=>setLocation(e.target.value)}><option value="">Select site location</option>{locations.map(item=><option key={item}>{item}</option>)}</select></label>
    <label className="block text-sm">Reason and circumstances<textarea className="block w-full rounded bg-slate-900 p-2" maxLength={4000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain why the discharge occurred"/></label>
    <button type="button" disabled={!valid} className="w-full rounded bg-red-800 p-3 disabled:opacity-40" onClick={()=>{if(!valid || !selectedOfficer)return;const before=remaining(weaponId);setRecords(prev=>[{id:crypto.randomUUID(),weaponId,officerId:selectedOfficer.id,officer:selectedOfficer.name,rounds:count,reason:reason.trim(),location:location.trim(),at:new Date().toISOString(),before,after:before-count},...prev]);setRounds('');setReason('');setOfficer('');setLocation('');setWeaponId('')}}>Record discharge for review</button>
    {records.map(r=><article className="rounded-lg border border-slate-600 p-3 text-sm" key={r.id}><strong>{r.weaponId} · {r.rounds} rounds discharged</strong><p>{r.officer} · {r.location} · {new Date(r.at).toLocaleString()}</p><p>{r.reason}</p><p>Recorded balance {r.before} → expected {r.after}</p><p className="text-amber-300">Pending management review and physical ammunition reconciliation</p></article>)}
  </section>;
}

function SupervisorDemo() {
  const tabs = [{id:'overview',label:'Overview'},{id:'guards',label:'My guards'},{id:'patrols',label:'Patrols'},{id:'exceptions',label:'Shift changes'},{id:'incidents',label:'Incidents'},{id:'armory',label:'Armory'}] as const;
  const [tab,setTab] = useState<(typeof tabs)[number]['id']>('overview');
  const changeTab = (next: typeof tab) => {setTab(next);window.scrollTo({top:0,behavior:'instant'});};
  type Attendance = 'Unconfirmed' | 'Present' | 'Late' | 'Absent';
  type DemoTap = { id: string; guardId: string; checkpointId: string; at: string; accepted: boolean; reason: string };
  const [attendance, setAttendance] = useState<Record<string, Attendance>>({});
  const [arrivals, setArrivals] = useState<Record<string, string>>({});
  const [taps, setTaps] = useState<DemoTap[]>([]);
  const [guard, setGuard] = useState('');
  const [checkpoint, setCheckpoint] = useState('');
  const [report, setReport] = useState('');
  const [reportGuard,setReportGuard] = useState('');
  const [reportLocation,setReportLocation] = useState('');
  const [reports, setReports] = useState<{ text: string; guardId?: string; guardName?: string; location: string; photos: IncidentPhoto[] }[]>([]);
  const [demoPhotos, setDemoPhotos] = useState<IncidentPhoto[]>([]);
  const [demoPhotoBusy, setDemoPhotoBusy] = useState(false);
  type ShiftException = { id: string; shiftId: string; guardId: string; guardName: string; kind: 'No show' | 'Early departure'; reason: string; at: string; post: string; previousAttendance: Attendance; arrivedAt?: string };
  type Cover = { id: string; exceptionId: string; guardId: string; guardName: string; at: string };
  const [exceptions, setExceptions] = useState<ShiftException[]>([]);
  const [covers, setCovers] = useState<Cover[]>([]);
  const [exceptionShift, setExceptionShift] = useState('');
  const [exceptionKind, setExceptionKind] = useState<ShiftException['kind']>('No show');
  const [exceptionReason, setExceptionReason] = useState('');
  const [vacancy, setVacancy] = useState('');
  const [reliefId, setReliefId] = useState('');
  const originalShifts = INITIAL_SHIFTS.filter(s => s.siteId === 'northgate' && s.status === 'ACTIVE');
  const reliefPool = [{id:'demo-relief-1',name:'Sample Relief Guard 01',callsign:'R-01'}, {id:'demo-relief-2',name:'Sample Relief Guard 02',callsign:'R-02'}];
  const roster = INITIAL_GUARDS.filter(g => g.siteId === 'northgate' && originalShifts.some(s=>s.guardId===g.id));
  const allShifts: ShiftAssignment[] = [...originalShifts];
  for (const cover of covers) {
    const event = exceptions.find(e=>e.id===cover.exceptionId);
    const previous = allShifts.find(s=>s.id===event?.shiftId);
    const relief = reliefPool.find(g=>g.id===cover.guardId);
    if (event && previous && relief) allShifts.push({...previous, id:cover.id, guardId:relief.id, guardName:relief.name, callsign:relief.callsign});
  }
  const shifts = allShifts.filter(s=>!exceptions.some(e=>e.shiftId===s.id));
  const guards = [...roster,...reliefPool].filter(g=>shifts.some(s=>s.guardId===g.id));
  // Keep guards who departed early available for retrospective incident reports; exclude no-shows.
  const shiftOfficers = allShifts.filter(s=>arrivals[s.guardId] && !exceptions.some(e=>e.shiftId===s.id && e.kind==='No show')).map(s=>({id:s.guardId,name:s.guardName,callsign:s.callsign,departed:exceptions.some(e=>e.shiftId===s.id)}));
  const vacant = exceptions.filter(e=>!covers.some(cover=>cover.exceptionId===e.id));
  const availableRelief = reliefPool.filter(g=>!allShifts.some(s=>s.guardId===g.id));
  const recordException = () => {
    const selected = shifts.find(s=>s.id===exceptionShift);
    if (!selected || !exceptionReason.trim()) return;
    if (exceptionKind==='No show' ? attended(selected.guardId) || taps.some(t=>t.guardId===selected.guardId && t.accepted) : !attended(selected.guardId)) return;
    const event: ShiftException = {id:crypto.randomUUID(),shiftId:selected.id,guardId:selected.guardId,guardName:selected.guardName,kind:exceptionKind,reason:exceptionReason.trim(),at:new Date().toISOString(),post:selected.post,previousAttendance:attendance[selected.guardId]??'Unconfirmed',arrivedAt:arrivals[selected.guardId]};
    setExceptions(prev=>[...prev,event]);
    // Do not overwrite a confirmed arrival when an officer leaves early.
    if(exceptionKind==='No show') setAttendance(prev=>({...prev,[selected.guardId]:'Absent'}));
    setVacancy(event.id); setExceptionShift('');setExceptionReason('');
  };
  const assignCover = () => {
    const event=vacant.find(e=>e.id===vacancy);
    const relief=availableRelief.find(g=>g.id===reliefId);
    if(!event || !relief) return;
    setCovers(prev=>[...prev,{id:crypto.randomUUID(),exceptionId:event.id,guardId:relief.id,guardName:relief.name,at:new Date().toISOString()}]);
    setAttendance(prev=>({...prev,[relief.id]:'Present'}));
    setArrivals(prev=>({...prev,[relief.id]:new Date().toISOString()}));
    setVacancy('');setReliefId('');
  };
  const checkpoints = INITIAL_CHECKPOINTS.filter(c => c.siteId === 'northgate');
  const locations = Array.from(new Set([...SITES.northgate.zoneOptions,...checkpoints.map(c=>c.label),'Other / location not listed']));
  // Explicit illustrative assignments, not live configuration or inferred map proximity.
  const demoRoutes: Record<string, string[]> = { 'ng-outer': ['cp-1','cp-3','cp-5','cp-6'], 'ng-inner': ['cp-2','cp-4'] };
  const routeFor = (guardId: string): string | null => {
    const original = roster.find(g=>g.id===guardId);
    if(original) return original.routeId;
    const cover = covers.find(c=>c.guardId===guardId);
    const event = exceptions.find(e=>e.id===cover?.exceptionId);
    return event ? routeFor(event.guardId) : null;
  };
  const requiredFor = (guardId: string) => demoRoutes[routeFor(guardId) ?? ''] ?? [];
  const attended = (guardId: string) => attendance[guardId] === 'Present' || attendance[guardId] === 'Late';
  const completed = (guardId: string, checkpointId: string) => taps.some(t=>t.accepted && t.guardId===guardId && t.checkpointId===checkpointId);
  const totalRequired = guards.reduce((n,g)=>n+requiredFor(g.id).length,0);
  const totalComplete = guards.reduce((n,g)=>n+requiredFor(g.id).filter(id=>completed(g.id,id)).length,0);
  const simulateTap = () => {
    if (!guards.some(g=>g.id===guard) || !checkpoints.some(c=>c.id===checkpoint)) return;
    const reason = !attended(guard) ? 'Attendance not confirmed' : !requiredFor(guard).includes(checkpoint) ? 'Checkpoint not assigned to this guard' : 'Verified sample tap';
    setTaps(prev=>[{id:crypto.randomUUID(),guardId:guard,checkpointId:checkpoint,at:new Date().toLocaleTimeString(),accepted:reason==='Verified sample tap',reason},...prev]);
  };
  return <main className="min-h-screen bg-slate-950 text-slate-100 p-4"><div className="mx-auto max-w-xl space-y-5">
    <header><p className="text-amber-300 text-sm font-bold">DEMO ONLY · Sample data · No live access</p><h1 className="text-2xl font-bold">Watchpost Supervisor</h1><p>{SITES.northgate?.name} · Sample night shift · 22:00–06:00</p></header>
    <nav aria-label="Supervisor sections" className="sticky top-0 z-20 grid grid-cols-3 gap-1 rounded-xl border border-slate-700 bg-slate-950 p-2 shadow-lg">{tabs.map(t=><button key={t.id} type="button" aria-current={tab===t.id?'page':undefined} onClick={()=>changeTab(t.id)} className={'rounded-lg px-2 py-3 text-xs font-semibold sm:text-sm '+(tab===t.id?'bg-blue-600 text-white':'text-slate-300 hover:bg-slate-800')}>{t.label}</button>)}</nav>
    <div hidden={tab!=='overview'}><section className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-800 p-4">Original roster<strong className="block text-2xl">{originalShifts.length}</strong></div><div className="rounded-xl bg-slate-800 p-4">Attendance confirmed<strong className="block text-2xl">{guards.filter(g=>attended(g.id)).length}/{guards.length}</strong></div><div className="rounded-xl bg-slate-800 p-4">Uncovered posts<strong className="block text-2xl">{vacant.length}</strong></div><div className="rounded-xl bg-slate-800 p-4">Individual patrol visits<strong className="block text-2xl">{totalComplete}/{totalRequired}</strong></div></section><section className="mt-4 space-y-2 rounded-xl bg-slate-800 p-4"><h2 className="font-bold">Quick actions</h2>{tabs.filter(t=>t.id!=='overview').map(t=><button type="button" key={t.id} onClick={()=>changeTab(t.id)} className="block w-full rounded-lg border border-slate-600 p-3 text-left">{t.label} <span className="float-right" aria-hidden="true">›</span></button>)}</section></div>
    <div hidden={tab!=='guards'}><section className="rounded-xl bg-slate-800 p-4 space-y-3"><h2 className="font-bold">My shift — roll call &amp; patrols</h2><p className="text-xs text-slate-300">Confirm attendance before recording sample taps. Requirements below are illustrative; each guard has a separate record.</p>{shifts.map(s=>{const required=requiredFor(s.guardId);const count=required.filter(id=>completed(s.guardId,id)).length;return <article key={s.id} className="rounded-lg border border-slate-600 p-3 space-y-2"><h3 className="font-semibold">{s.guardName} · {s.callsign}</h3><p className="text-sm text-slate-300">{s.post} · {s.window}</p><label className="block text-sm">Attendance<select className="block w-full rounded bg-slate-900 p-2" value={attendance[s.guardId]??'Unconfirmed'} disabled={attended(s.guardId)} onChange={e=>{const status=e.target.value as Attendance;setAttendance(prev=>({...prev,[s.guardId]:status}));if(status==='Present'||status==='Late')setArrivals(prev=>({...prev,[s.guardId]:prev[s.guardId]??new Date().toISOString()}));}}>{(['Unconfirmed','Present','Late'] as const).map(status=><option key={status}>{status}</option>)}</select></label>{arrivals[s.guardId] && <p className="text-xs text-slate-300">Attendance recorded: {new Date(arrivals[s.guardId]).toLocaleString()}</p>}{required.length?<><p className="text-sm font-semibold">Assigned checkpoints — {count}/{required.length} completed</p><ul className="space-y-1">{required.map(id=><li key={id} className="flex justify-between gap-3 text-xs"><span>{checkpoints.find(c=>c.id===id)?.label??id}</span><span className={completed(s.guardId,id)?'text-green-300':'text-amber-300'}>{completed(s.guardId,id)?'Verified':'Pending'}</span></li>)}</ul></>:<p className="text-xs text-slate-300">Fixed post — no patrol visits required in this sample.</p>}</article>})}</section></div>
    <div hidden={tab!=='exceptions'}><section className="rounded-xl bg-slate-800 p-4 space-y-3"><h2 className="font-bold">Shift exceptions &amp; relief guards</h2><p className="text-xs text-slate-300">Sample only. Preserve the original assignment and record any replacement separately.</p>
      <label className="block text-sm">Affected guard<select className="block w-full rounded bg-slate-900 p-2" value={exceptionShift} onChange={e=>setExceptionShift(e.target.value)}><option value="">Select active assignment</option>{shifts.map(s=><option value={s.id} key={s.id}>{s.guardName} · {s.post}</option>)}</select></label>
      <label className="block text-sm">Exception<select className="block w-full rounded bg-slate-900 p-2" value={exceptionKind} onChange={e=>setExceptionKind(e.target.value as ShiftException['kind'])}><option>No show</option><option>Early departure</option></select></label>
      <label className="block text-sm">Reason (required; enter unknown if no-show reason is not known)<textarea className="block w-full rounded bg-slate-900 p-2" maxLength={1000} value={exceptionReason} onChange={e=>setExceptionReason(e.target.value)} placeholder="Illness, emergency, no contact or other reason"/></label>
      {exceptionShift && (()=>{const s=shifts.find(s=>s.id===exceptionShift);return s && (exceptionKind==='No show'?attended(s.guardId)||taps.some(t=>t.guardId===s.guardId&&t.accepted):!attended(s.guardId))?<p className="text-xs text-amber-300">No-show requires unconfirmed attendance and no verified taps; early departure requires confirmed attendance.</p>:null})()}
      <button type="button" className="w-full rounded bg-amber-600 p-3 disabled:opacity-40" disabled={!exceptionReason.trim() || !shifts.some(s=>s.id===exceptionShift && (exceptionKind==='No show'?!attended(s.guardId)&&!taps.some(t=>t.guardId===s.guardId&&t.accepted):attended(s.guardId)))} onClick={recordException}>Record shift exception</button>
      <h3 className="font-semibold text-sm">Cover an uncovered post</h3>
      <select aria-label="Uncovered post" className="w-full rounded bg-slate-900 p-2" value={vacancy} onChange={e=>setVacancy(e.target.value)}><option value="">Choose uncovered post</option>{vacant.map(e=><option key={e.id} value={e.id}>{e.post} · {e.guardName}</option>)}</select>
      <select aria-label="Available relief guard" className="w-full rounded bg-slate-900 p-2" value={reliefId} onChange={e=>setReliefId(e.target.value)}><option value="">Choose registered sample relief guard</option>{availableRelief.map(g=><option value={g.id} key={g.id}>{g.name} · {g.callsign}</option>)}</select>
      <button type="button" className="w-full rounded bg-blue-600 p-3 disabled:opacity-40" disabled={!vacant.some(e=>e.id===vacancy)||!availableRelief.some(g=>g.id===reliefId)} onClick={assignCover}>Confirm relief guard arrived</button>
      {exceptions.map(e=>{const cover=covers.find(c=>c.exceptionId===e.id);return <article key={e.id} className="rounded-lg border border-slate-600 p-3 text-sm"><strong>{e.guardName} — {e.kind}</strong><p>{e.post} · {new Date(e.at).toLocaleString()}</p><p>{e.reason}</p><p className="text-xs">Prior attendance: {e.previousAttendance}{e.arrivedAt ? ' · Recorded arrival: '+new Date(e.arrivedAt).toLocaleString() : ''}</p><p className={cover?'text-green-300':'text-amber-300'}>{cover?'Covered by '+cover.guardName+' at '+new Date(cover.at).toLocaleTimeString():'Uncovered — notify management'}</p></article>})}
    </section></div>
    <div hidden={tab!=='armory'}><SupervisorDemoDischarge officers={shiftOfficers} locations={locations}/></div>
    <div hidden={tab!=='patrols'}><section className="rounded-xl bg-slate-800 p-4 space-y-3"><h2 className="font-bold">Simulate guard NFC tap</h2><label className="block">Guard card<select className="block w-full bg-slate-900 p-3 rounded" value={guard} onChange={e=>setGuard(e.target.value)}><option value="">Select sample guard</option>{guards.map(g=><option key={g.id} value={g.id}>{g.name} · {g.callsign}</option>)}</select></label><label className="block">Checkpoint<select className="block w-full bg-slate-900 p-3 rounded" value={checkpoint} onChange={e=>setCheckpoint(e.target.value)}><option value="">Select checkpoint</option>{checkpoints.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label><button disabled={!guard || !checkpoint} className="w-full rounded bg-blue-600 p-3 disabled:opacity-40" onClick={simulateTap}>Simulate card tap</button><h3 className="text-sm font-semibold">Tap history</h3>{taps.slice(0,20).map(t=><p key={t.id} className={'rounded border border-slate-700 p-2 text-xs '+(t.accepted?'text-green-300':'text-amber-300')}>{t.at} · {allShifts.find(s=>s.guardId===t.guardId)?.guardName} · {checkpoints.find(c=>c.id===t.checkpointId)?.label} · {t.reason}</p>)}</section></div>
    <div hidden={tab!=='incidents'}><section className="rounded-xl bg-slate-800 p-4 space-y-3"><h2 className="font-bold">Report sample incident</h2><label className="block text-sm">Guard involved (optional)<select className="block w-full rounded bg-slate-900 p-2" value={reportGuard} onChange={e=>setReportGuard(e.target.value)}><option value="">No guard involved / not known</option>{shiftOfficers.map(g=><option key={g.id} value={g.id}>{g.name} · {g.callsign}{g.departed?" (left shift)":""}</option>)}</select></label><label className="block text-sm">Incident location<select className="block w-full rounded bg-slate-900 p-2" value={reportLocation} onChange={e=>setReportLocation(e.target.value)}><option value="">Select site location</option>{locations.map(item=><option key={item}>{item}</option>)}</select></label><textarea className="w-full bg-slate-900 rounded p-3" value={report} onChange={e=>setReport(e.target.value)} placeholder="Describe the incident"/><SupervisorIncidentPhotos photos={demoPhotos} onChange={setDemoPhotos} busy={demoPhotoBusy} onBusy={setDemoPhotoBusy}/><button disabled={demoPhotoBusy || !report.trim() || !locations.includes(reportLocation) || (!!reportGuard && !shiftOfficers.some(g=>g.id===reportGuard))} className="w-full rounded bg-blue-600 p-3 disabled:opacity-40" onClick={()=>{setReports(prev=>[{text:report.trim(),location:reportLocation,guardId:reportGuard||undefined,guardName:shiftOfficers.find(g=>g.id===reportGuard)?.name,photos:demoPhotos},...prev]);setReport('');setReportGuard('');setReportLocation('');setDemoPhotos([])}}>Record demo incident</button>{reports.map((item,i)=><div key={i} className="rounded border border-slate-700 p-3"><p className="font-semibold">{item.location}</p><p>{item.text}</p>{item.guardName && <p className="text-xs text-slate-300">Guard involved: {item.guardName}</p>}<div className="grid grid-cols-2 gap-2">{item.photos.map(photo=><img key={photo.id} src={photo.dataUrl} alt={photo.name} className="w-full rounded"/>)}</div></div>)}</section></div>
    <p className="text-sm text-slate-400">Simulation only. Records reset on reload. No real NFC, authentication, deadline monitoring or server writes.</p><a className="underline" href="/supervisor">Real supervisor sign-in</a>
  </div></main>;
}

export default function App() {
  if (typeof window !== 'undefined' && /^\/supervisor\/demo\/?$/i.test(window.location.pathname) && isDemoPreviewEnabled(import.meta.env.VITE_DEMO_MODE, window.location.hostname)) return <SupervisorDemo />;
  if (typeof window !== 'undefined' && /^\/invite\/[A-Za-z0-9_-]{43}\/?$/.test(window.location.pathname)) return <AcceptInviteView />;
  return <WatchpostApp />;
}

function WatchpostApp() {
  const initial = useMemo(() => loadInitialState(), []);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [accessVerified, setAccessVerified] = useState(false);
  const [assignedGatehouseSite, setAssignedGatehouseSite] = useState<AssignedGatehouseSite | null>(null);
  const [assignedGuardSite, setAssignedGuardSite] = useState<AssignedGuardSite | null>(null);
  const [assignedSiteOptions, setAssignedSiteOptions] = useState<AssignedGatehouseSite[]>([]);
  const idTokenRef = useRef<string | null>(null);

  const [sites, setSites] = useState<Record<SiteId, SiteConfig>>(initial.sites);
  const [activeSiteId, setActiveSiteId] = useState<SiteId>(initial.activeSiteId);
  const [activeTab, setActiveTab] = useState<NavTab>('live');
  const [guards, setGuards] = useState<Guard[]>(initial.guards);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>(initial.checkpoints);
  const [incidents, setIncidents] = useState<Incident[]>(initial.incidents);
  const [activity, setActivity] = useState<ActivityLogEntry[]>(initial.activity);
  const [shifts, setShifts] = useState<ShiftAssignment[]>(initial.shifts);
  const [sensors, setSensors] = useState<SensorNode[]>(initial.sensors);
  const [pushAlerts, setPushAlerts] = useState<PushAlert[]>(initial.pushAlerts);
  const [visitors, setVisitors] = useState<VisitorRecord[]>(initial.visitors);
  const [passDownLogs, setPassDownLogs] = useState<PassDownLogRecord[]>(
    initial.passDownLogs
  );
  const [armoryWeapons, setArmoryWeapons] = useState<ArmoryWeaponRecord[]>(
    initial.armoryWeapons
  );
  const [armoryHandovers, setArmoryHandovers] = useState<ArmoryHandoverLog[]>(
    initial.armoryHandovers
  );
  const [siteBriefings, setSiteBriefings] = useState<
    Record<SiteId, SiteMapsBriefing>
  >({});

  const [isDark, setIsDark] = useState<boolean>(initial.isDark);
  // Off by default: this drives a fabricated per-second position/checkpoint
  // simulation, not real device telemetry. Guards here use physical tap
  // cards, not phones, so there is no live GPS feed to show by default -
  // leaving this on by default misrepresented demo data as real activity.
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [autoSensorSim, setAutoSensorSim] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [selectedGuardId, setSelectedGuardId] = useState<string | null>('g-1');
  const [selectedCheckpointId, setSelectedCheckpointId] = useState<string | null>(
    null
  );

  const [incidentModalOpen, setIncidentModalOpen] = useState<boolean>(false);
  const [incidentDefaultGuardId, setIncidentDefaultGuardId] = useState<
    string | null
  >(null);
  const [incidentPrefill, setIncidentPrefill] =
    useState<IncidentPrefill | null>(null);
  const [checkInModalOpen, setCheckInModalOpen] = useState<boolean>(false);
  const [manageSitesModalOpen, setManageSitesModalOpen] =
    useState<boolean>(false);
  const [qrPrintModalOpen, setQrPrintModalOpen] = useState<boolean>(false);
  const [qrScannerModalOpen, setQrScannerModalOpen] = useState<boolean>(false);
  const [scannerCheckpointId, setScannerCheckpointId] = useState<string | null>(
    null
  );
  const [cloudSyncModalOpen, setCloudSyncModalOpen] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>(() => formatClockNow());
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState<boolean>(false);

  const [browserPushPermission, setBrowserPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  // Listen for Google Maps quota exceeded notifications across the app lifecycle
  useEffect(() => {
    const handleQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    };
  }, []);

  // Helper to perform authenticated API calls using in-memory Firebase ID token
  const authedFetch = useCallback(
    async (input: string, init: RequestInit = {}) => {
      if (DEMO_MODE) {
        const path = input;
        let payload: Record<string, unknown> = { ok: true };
        if (path.endsWith('/api/organisations')) payload = { companies: [] };
        else if (/\/api\/organisations\/\d+\/clients$/.test(path)) payload = { clients: [] };
        else if (/\/api\/organisations\/\d+\/currencies$/.test(path)) payload = { currencies: [] };
        else if (/\/api\/organisations\/\d+\/sites$/.test(path)) payload = { sites: [] };
        else if (/\/site-assignments$/.test(path)) payload = { assignments: [] };
        else if (/\/site-assignment-events$/.test(path)) payload = { events: [] };
        else if (/\/membership-events$/.test(path)) payload = { events: [] };
        else if (/\/members$/.test(path)) payload = { members: [] };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Authentication required');
      }
      const token = await currentUser.getIdToken();
      idTokenRef.current = token;
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${token}`);
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(input, { ...init, headers });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
          quotaExceeded?: boolean;
        };
        if (res.status === 429 || errBody.quotaExceeded) {
          notifyMapsQuotaExceeded();
        }
        throw new Error(
          errBody.error || `Request failed (${res.status})`
        );
      }
      return res;
    },
    []
  );

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Firebase Auth listener + Firestore subscriptions + Cloud SQL workspace hydration
  useEffect(() => {
    if (DEMO_MODE) {
      setAuthUser(null);
      setAuthReady(true);
      setIsSimulating(true);
      return;
    }

    let unsubPrefs: (() => void) | undefined;
    let unsubBriefings: (() => void) | undefined;
    let cancelled = false;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubPrefs?.();
      unsubBriefings?.();
      unsubPrefs = undefined;
      unsubBriefings = undefined;

      setAuthReady(false);
      setAccessVerified(false);
      setAssignedGatehouseSite(null);
      setAssignedGuardSite(null);
      setAssignedSiteOptions([]);

      if (!user) {
        idTokenRef.current = null;
        setAssignedGatehouseSite(null);
        setAssignedGuardSite(null);
        setAssignedSiteOptions([]);
        setAuthUser(null);
        setAuthReady(true);
        return;
      }

      setAuthUser(user);
      setIsSimulating(false);

      // Never carry demo data or another signed-in user's in-memory state into
      // an authenticated workspace. PostgreSQL hydration repopulates supported
      // operational records below; unsupported modules remain empty until their
      // own persistence endpoints are implemented.
      setSites({});
      setActiveSiteId('');
      setGuards([]);
      setCheckpoints([]);
      setIncidents([]);
      setActivity([]);
      setShifts([]);
      setSensors([]);
      setPushAlerts([]);
      setVisitors([]);
      setPassDownLogs([]);
      setArmoryWeapons([]);
      setArmoryHandovers([]);
      setSiteBriefings({});

      try {
        idTokenRef.current = await user.getIdToken();

        const assignedResponse = await authedFetch('/api/ops/assigned-sites');
        if (!assignedResponse.ok) throw new Error('Unable to verify site access');
        const assignedData = await assignedResponse.json() as { sites?: AssignedGatehouseSite[] };
        if (!Array.isArray(assignedData.sites)) throw new Error('Invalid site access response');
        if (cancelled || auth.currentUser?.uid !== user.uid) return;
        const options = SUPERVISOR_ONLY ? assignedData.sites.filter(site => site.role === 'site_supervisor') : assignedData.sites;
        setAssignedSiteOptions(options);
        if (options.length > 0) {
          if (options.length === 1) {
            const only = options[0];
            if (only.role === 'gatehouse_operator') setAssignedGatehouseSite(only);
            else setAssignedGuardSite(only as AssignedGuardSite);
          }
          setAccessVerified(true);
          return;
        }

        if (SUPERVISOR_ONLY) { setAccessVerified(true); return; }

        await ensureUserDocuments(user, {
          activeSiteId: initial.activeSiteId,
          isDark: initial.isDark,
          autoSensorSim: false,
        });

        if (cancelled) return;

        unsubPrefs = subscribeUserWorkspacePrefs(user.uid, (prefs) => {
          setIsDark(prefs.isDark);
          setAutoSensorSim(prefs.autoSensorSim);
          setActiveSiteId((prev) =>
            prefs.activeSiteId ? prefs.activeSiteId : prev
          );
        });

        unsubBriefings = subscribeSiteBriefings(user.uid, (briefings) => {
          setSiteBriefings((prev) => ({ ...prev, ...briefings }));
        });

        // Hydrate operational state from Cloud SQL PostgreSQL
        const res = await authedFetch('/api/ops/workspace');
        const data = (await res.json()) as {
          empty: boolean;
          workspace?: PersistedState & {
            briefings?: Record<SiteId, SiteMapsBriefing>;
          };
        };

        if (!res.ok) throw new Error('Unable to verify workspace access');
        if (cancelled || auth.currentUser?.uid !== user.uid) return;
        setAccessVerified(true);

        if (data.empty) {
          // A newly authenticated account must start with an empty real workspace.
          // Demo seed data remains a local prototype experience and is never uploaded
          // automatically into a user's operational database.
          setSites({});
          setActiveSiteId('');
          setGuards([]);
          setCheckpoints([]);
          setIncidents([]);
          setActivity([]);
          setShifts([]);
          setSensors([]);
          setPushAlerts([]);
          setVisitors([]);
          setPassDownLogs([]);
          setArmoryWeapons([]);
          setArmoryHandovers([]);
          setSiteBriefings({});
          setIsSimulating(false);
        } else if (data.workspace) {
          const ws = data.workspace;
          if (ws.sites && Object.keys(ws.sites).length > 0) {
            setSites(ws.sites);
            const firstSiteId = Object.keys(ws.sites)[0];
            setActiveSiteId((prev) => (ws.sites[prev] ? prev : firstSiteId));
          }
          if (ws.guards?.length) setGuards(ws.guards);
          if (ws.checkpoints?.length) setCheckpoints(ws.checkpoints);
          if (ws.incidents) setIncidents(ws.incidents);
          if (ws.sensors?.length) setSensors(ws.sensors);
          if (ws.pushAlerts) setPushAlerts(ws.pushAlerts);
          if (ws.shifts?.length) setShifts(ws.shifts);
          if (ws.activity?.length) setActivity(ws.activity);
          if (ws.visitors) setVisitors(ws.visitors);
          if (ws.passDownLogs) setPassDownLogs(ws.passDownLogs);
          if (ws.armoryWeapons) setArmoryWeapons(ws.armoryWeapons);
          if (ws.armoryHandovers) setArmoryHandovers(ws.armoryHandovers);
          if (ws.briefings) {
            setSiteBriefings((prev) => ({ ...ws.briefings, ...prev }));
          }
        }
      } catch (error) {
        console.error('Failed to synchronize Watchpost workspace:', error);
      } finally {
        // Release the auth gate after hydration succeeds or fails. Without this,
        // a signed-in user can remain on the loading screen indefinitely.
        if (!cancelled) setAuthReady(true);
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      unsubPrefs?.();
      unsubBriefings?.();
    };
  }, [authedFetch, initial.activeSiteId, initial.isDark]);

  // Persist operational state locally as fast client cache
  useEffect(() => {
    // Keep the local demo cache separate from authenticated operational data.
    // Authenticated records are persisted through the API, not this shared key.
    if (authUser) return;

    try {
      const payload: PersistedState = {
        sites,
        activeSiteId,
        guards,
        checkpoints,
        incidents,
        activity: activity.slice(0, 50),
        shifts,
        sensors,
        pushAlerts: pushAlerts.slice(0, 30),
        visitors,
        passDownLogs,
        armoryWeapons,
        armoryHandovers,
        isDark,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [
    sites,
    activeSiteId,
    guards,
    checkpoints,
    incidents,
    activity,
    shifts,
    sensors,
    pushAlerts,
    visitors,
    passDownLogs,
    armoryWeapons,
    armoryHandovers,
    isDark,
    authUser,
  ]);

  const handleSelectSite = useCallback(
    (siteId: SiteId) => {
      setActiveSiteId(siteId);
      setSelectedCheckpointId(null);
      const firstGuard = guards.find((g) => g.siteId === siteId);
      setSelectedGuardId(firstGuard?.id ?? null);
      if (authUser) {
        void saveUserWorkspacePrefs(authUser.uid, { activeSiteId: siteId }).catch(
          console.error
        );
      }
    },
    [guards, authUser]
  );

  const appendActivity = useCallback(
    (entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>): ActivityLogEntry => {
      const fullEntry: ActivityLogEntry = {
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: formatClockNow(),
        ...entry,
      };
      setActivity((prev) => [fullEntry, ...prev.slice(0, 39)]);
      return fullEntry;
    },
    []
  );

  // Trigger a sensor motion or perimeter breach push alert to guards
  const triggerSensorAlert = useCallback(
    (sensorId: string) => {
      const sensor = sensors.find((s) => s.id === sensorId);
      if (!sensor || !sensor.armed) return;

      const siteGuards = guards.filter(
        (g) => g.siteId === sensor.siteId && g.status !== GuardStatus.OFF_DUTY
      );

      const sortedGuards = [...siteGuards].sort((a, b) => {
        const distA = Math.hypot(a.position.x - sensor.x, a.position.y - sensor.y);
        const distB = Math.hypot(b.position.x - sensor.x, b.position.y - sensor.y);
        return distA - distB;
      });
      const targetGuards = sortedGuards.slice(0, 2);
      const targetIds = targetGuards.map((g) => g.id);
      const targetCallsigns = targetGuards.map((g) => g.callsign);

      const isBreach = sensor.type === 'PERIMETER_BREACH';
      const title = isBreach
        ? `Perimeter Breach Detected — ${sensor.label}`
        : sensor.type === 'DOOR_CONTACT'
        ? `Door Forced / Propped — ${sensor.label}`
        : `Motion Detected — ${sensor.label}`;
      const message = `${sensor.code} triggered in ${sensor.zone}. Immediate push alert dispatched to nearest units (${targetCallsigns.join(', ') || 'Site Command'}).`;

      let usedBrowserPush = false;
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`Watchpost Alert · ${sensor.code}`, {
            body: `${title} (${sensor.zone})`,
            tag: sensor.id,
          });
          usedBrowserPush = true;
        } catch {
          usedBrowserPush = false;
        }
      }

      const newAlert: PushAlert = {
        id: `ALR-${Math.floor(910 + Math.random() * 89)}`,
        siteId: sensor.siteId,
        sensorCode: sensor.code,
        sensorType: sensor.type,
        zone: sensor.zone,
        x: sensor.x,
        y: sensor.y,
        severity: isBreach ? 'CRITICAL' : 'HIGH',
        title,
        message,
        detectedAt: formatClockNow(),
        targetGuardIds: targetIds,
        targetGuardCallsigns: targetCallsigns,
        acknowledgedByCallsigns: [],
        status: 'ACTIVE',
        deliveryChannel: usedBrowserPush ? 'IN_APP_AND_PUSH' : 'IN_APP_ONLY',
      };

      setPushAlerts((prev) => [newAlert, ...prev]);

      const activityEntry = appendActivity({
        siteId: sensor.siteId,
        guardName: targetGuards[0]?.name ?? 'Dispatch Control',
        callsign: targetCallsigns.join(', ') || 'CMD',
        type: 'ALERT',
        message: `Push alert sent for ${sensor.code} (${sensor.zone})`,
      });

      if (authUser) {
        void authedFetch('/api/ops/alerts', {
          method: 'POST',
          body: JSON.stringify({ alert: newAlert, activityEntry }),
        }).catch(console.error);
      }
    },
    [sensors, guards, appendActivity, authUser, authedFetch]
  );

  const sitesRef = useRef(sites);
  sitesRef.current = sites;
  const guardsRef = useRef(guards);
  guardsRef.current = guards;
  const checkpointsRef = useRef(checkpoints);
  checkpointsRef.current = checkpoints;

  // Live Patrol Simulation Tick (1s interval)
  useEffect(() => {
    if (!isSimulating || (!authUser && !DEMO_MODE)) return;

    const timer = window.setInterval(() => {
      const scannedEvents: {
        siteId: SiteId;
        guardName: string;
        callsign: string;
        cpCode: string;
        cpLabel: string;
      }[] = [];

      const currentSites = sitesRef.current;
      const updatedGuards = guardsRef.current.map((guard) => {
        if (guard.status === GuardStatus.OFF_DUTY) return guard;

        const nextCheckIn = guard.lastCheckInSecAgo + 1;
        let nextStatus = guard.status;
        if (
          nextCheckIn > guard.checkInIntervalSec &&
          guard.status !== GuardStatus.ALERT
        ) {
          nextStatus = GuardStatus.OVERDUE_CHECKIN;
        }

        let nextPos = guard.position;
        let nextWpIdx = guard.waypointIndex;
        let nextProgress = guard.segmentProgress;

        if (
          guard.routeId &&
          (guard.status === GuardStatus.ON_PATROL ||
            guard.status === GuardStatus.OVERDUE_CHECKIN)
        ) {
          const site = currentSites[guard.siteId];
          const route = site?.patrolRoutes.find((r) => r.id === guard.routeId);
          if (route && route.waypoints.length >= 2) {
            const step = 0.045;
            nextProgress += step;
            if (nextProgress >= 1) {
              nextProgress = 0;
              nextWpIdx = (nextWpIdx + 1) % route.waypoints.length;
            }
            const startWp = route.waypoints[nextWpIdx];
            const endWp =
              route.waypoints[(nextWpIdx + 1) % route.waypoints.length];
            nextPos = {
              x: Math.round(startWp.x + (endWp.x - startWp.x) * nextProgress),
              y: Math.round(startWp.y + (endWp.y - startWp.y) * nextProgress),
            };
          }
        }

        return {
          ...guard,
          position: nextPos,
          waypointIndex: nextWpIdx,
          segmentProgress: nextProgress,
          lastCheckInSecAgo: nextCheckIn,
          status: nextStatus,
        };
      });

      const updatedCheckpoints = checkpointsRef.current.map((cp) => {
        const nearbyGuard = updatedGuards.find(
          (g) =>
            g.siteId === cp.siteId &&
            g.status === GuardStatus.ON_PATROL &&
            Math.hypot(g.position.x - cp.x, g.position.y - cp.y) < 18
        );

        if (nearbyGuard && cp.lastScannedSecAgo > 25) {
          scannedEvents.push({
            siteId: cp.siteId,
            guardName: nearbyGuard.name,
            callsign: nearbyGuard.callsign,
            cpCode: cp.code,
            cpLabel: cp.label,
          });
          return {
            ...cp,
            lastScannedSecAgo: 0,
            lastGuardName: nearbyGuard.name,
            status: CheckpointStatus.VERIFIED,
          };
        }

        const nextAge = cp.lastScannedSecAgo + 1;
        let nextCpStatus = CheckpointStatus.VERIFIED;
        if (nextAge >= cp.intervalSec) {
          nextCpStatus = CheckpointStatus.OVERDUE;
        } else if (nextAge >= cp.intervalSec * 0.8) {
          nextCpStatus = CheckpointStatus.DUE_SOON;
        }

        return {
          ...cp,
          lastScannedSecAgo: nextAge,
          status: nextCpStatus,
        };
      });

      setGuards(updatedGuards);
      setCheckpoints(updatedCheckpoints);

      if (scannedEvents.length > 0) {
        setActivity((prev) =>
          [
            ...scannedEvents.map((ev) => ({
              id: `act-${Date.now()}-${ev.cpCode}`,
              siteId: ev.siteId,
              timestamp: formatClockNow(),
              guardName: ev.guardName,
              callsign: ev.callsign,
              type: 'CHECKPOINT' as const,
              message: `Auto-scanned ${ev.cpCode} (${ev.cpLabel})`,
            })),
            ...prev,
          ].slice(0, 40)
        );
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isSimulating, authUser]);

  // Optional automatic sensor feed simulation
  useEffect(() => {
    if (!autoSensorSim || !authUser) return;
    const interval = window.setInterval(() => {
      const siteSensors = sensors.filter(
        (s) => s.siteId === activeSiteId && s.armed
      );
      if (siteSensors.length > 0) {
        const pick =
          siteSensors[Math.floor(Math.random() * siteSensors.length)];
        triggerSensorAlert(pick.id);
      }
    }, 28000);
    return () => window.clearInterval(interval);
  }, [autoSensorSim, activeSiteId, sensors, triggerSensorAlert, authUser]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-sm">
        Initializing Watchpost Console...
      </div>
    );
  }

  if (!authUser && !DEMO_MODE) {
    return <AuthGate />;
  }

  if (authUser && !accessVerified) {
    return <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center"><h1 className="text-xl font-bold">Unable to verify workspace access</h1><p>Your dashboard is locked until your access can be verified.</p><button type="button" onClick={() => window.location.reload()}>Retry</button><button type="button" onClick={() => void signOut(auth)}>Sign out</button></main>;
  }

  if (SUPERVISOR_ONLY && authUser && assignedSiteOptions.length === 0) {
    return <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center"><h1 className="text-xl font-bold">Supervisor access required</h1><p>Sign in with an account assigned as a site supervisor.</p><button type="button" onClick={() => void signOut(auth)}>Sign out</button></main>;
  }

  // Derived slices for active site
  const allSitesList = Object.values(sites);
  const activeSite: SiteConfig = sites[activeSiteId] ?? allSitesList[0] ?? {
    id: '',
    name: 'No site selected',
    address: 'Create a monitored site to begin operations.',
    timezoneLabel: 'UTC',
    buildings: [],
    gates: [],
    patrolRoutes: [],
    zoneOptions: [],
  };
  const siteGuards = guards.filter((g) => g.siteId === activeSiteId);
  const siteCheckpoints = checkpoints.filter((c) => c.siteId === activeSiteId);
  const siteIncidents = incidents.filter((i) => i.siteId === activeSiteId);
  const siteActivity = activity.filter((a) => a.siteId === activeSiteId);
  const siteShifts = shifts.filter((s) => s.siteId === activeSiteId);
  const siteSensors = sensors.filter((s) => s.siteId === activeSiteId);
  const sitePushAlerts = pushAlerts.filter((p) => p.siteId === activeSiteId);
  const siteVisitors = visitors.filter((v) => v.siteId === activeSiteId);
  const sitePassDownLogs = passDownLogs.filter((p) => p.siteId === activeSiteId);

  const onSiteVisitorCount = siteVisitors.filter(
    (v) => v.status === 'ON_SITE'
  ).length;

  const openIncidentCount = siteIncidents.filter(
    (i) => i.status !== IncidentStatus.RESOLVED
  ).length;
  const activeAlertCount = sitePushAlerts.filter(
    (p) => p.status === 'ACTIVE'
  ).length;
  const overdueGuardCount = siteGuards.filter(
    (g) =>
      g.status === GuardStatus.OVERDUE_CHECKIN || g.status === GuardStatus.ALERT
  ).length;

  // Action Handlers
  const handleVerifyCheckIn = (guardId: string) => {
    const target = guards.find((g) => g.id === guardId);
    if (!target || target.status === GuardStatus.OFF_DUTY) return;

    const updatedGuard: Guard = {
      ...target,
      lastCheckInSecAgo: 0,
      status: target.routeId ? GuardStatus.ON_PATROL : GuardStatus.STATIONARY,
      notes: `Check-in verified at ${formatClockNow()}`,
    };

    setGuards((prev) =>
      prev.map((g) => (g.id === guardId ? updatedGuard : g))
    );

    const activityEntry = appendActivity({
      siteId: target.siteId,
      guardName: target.name,
      callsign: target.callsign,
      type: 'CHECKIN',
      message: 'Radio wellness check-in confirmed by dispatch',
    });

    void authedFetch('/api/ops/guards/sync', {
      method: 'POST',
      body: JSON.stringify({
        guards: [updatedGuard],
        activityEntries: [activityEntry],
      }),
    }).catch(console.error);
  };

  const handleAssignGuardRoute = (guardId: string, routeId: string | null) => {
    const target = guards.find((g) => g.id === guardId);
    if (!target) return;

    const route = routeId
      ? sites[target.siteId]?.patrolRoutes.find((r) => r.id === routeId)
      : undefined;

    const updatedGuard: Guard = {
      ...target,
      routeId,
      waypointIndex: 0,
      segmentProgress: 0,
      position: route?.waypoints[0] ?? target.position,
      notes: routeId
        ? `Assigned to ${route?.name ?? 'patrol route'} at ${formatClockNow()}`
        : `Route assignment cleared at ${formatClockNow()}`,
    };

    setGuards((prev) =>
      prev.map((g) => (g.id === guardId ? updatedGuard : g))
    );

    const activityEntry = appendActivity({
      siteId: target.siteId,
      guardName: target.name,
      callsign: target.callsign,
      type: 'DISPATCH',
      message: routeId
        ? `Route assigned: ${route?.name ?? routeId}`
        : 'Route assignment removed',
    });

    void authedFetch('/api/ops/guards/sync', {
      method: 'POST',
      body: JSON.stringify({
        guards: [updatedGuard],
        activityEntries: [activityEntry],
      }),
    }).catch(console.error);
  };

  const handleUpdateGuardCardUid = (guardId: string, cardUid: string) => {
    const target = guards.find((g) => g.id === guardId);
    if (!target) return;

    const trimmed = cardUid.trim();
    const updatedGuard: Guard = {
      ...target,
      cardUid: trimmed || undefined,
    };

    setGuards((prev) =>
      prev.map((g) => (g.id === guardId ? updatedGuard : g))
    );

    void authedFetch('/api/ops/guards/sync', {
      method: 'POST',
      body: JSON.stringify({ guards: [updatedGuard] }),
    }).catch(console.error);
  };

  const handleUpdateCheckpointInterval = (
    checkpointId: string,
    intervalSec: number
  ) => {
    const cp = checkpoints.find((c) => c.id === checkpointId);
    if (!cp) return;

    const clamped = Math.min(Math.max(Math.round(intervalSec), 60), 24 * 3600);
    const updatedCp: Checkpoint = { ...cp, intervalSec: clamped };

    setCheckpoints((prev) =>
      prev.map((item) => (item.id === checkpointId ? updatedCp : item))
    );

    const site = sites[cp.siteId];
    if (!DEMO_MODE && site) {
      // The old '/api/ops/checkpoints/scan' endpoint was retired (it now
      // returns 410) in favour of the secure per-checkpoint scan route, but
      // this cadence edit isn't a scan — it's a config change — so it reuses
      // the same starter-checkpoints upsert path the "Add a checkpoint" flow
      // in ManageSitesModal uses, which does persist intervalSec.
      void authedFetch('/api/ops/sites', {
        method: 'PUT',
        body: JSON.stringify({ site, starterCheckpoints: [updatedCp] }),
      }).catch(console.error);
    }
  };

  const handleDispatchCheckIn = (target: 'ALL' | string, note: string) => {
    const nowStr = formatClockNow();
    const updatedGuards: Guard[] = [];

    setGuards((prev) =>
      prev.map((g) => {
        if (g.siteId !== activeSiteId || g.status === GuardStatus.OFF_DUTY) {
          return g;
        }
        if (target !== 'ALL' && g.id !== target) return g;
        const next: Guard = {
          ...g,
          lastCheckInSecAgo: 0,
          status: g.routeId ? GuardStatus.ON_PATROL : GuardStatus.STATIONARY,
          notes: `${note} (${nowStr})`,
        };
        updatedGuards.push(next);
        return next;
      })
    );

    let activityEntry: ActivityLogEntry | undefined;
    if (target === 'ALL') {
      activityEntry = appendActivity({
        siteId: activeSiteId,
        guardName: 'All Active Units',
        callsign: 'SITE',
        type: 'DISPATCH',
        message: `Site-wide check-in confirmed: ${note}`,
      });
    } else {
      const g = guards.find((item) => item.id === target);
      if (g) {
        activityEntry = appendActivity({
          siteId: activeSiteId,
          guardName: g.name,
          callsign: g.callsign,
          type: 'CHECKIN',
          message: `Confirmed check-in: ${note}`,
        });
      }
    }

    if (updatedGuards.length > 0) {
      void authedFetch('/api/ops/guards/sync', {
        method: 'POST',
        body: JSON.stringify({
          guards: updatedGuards,
          activityEntries: activityEntry ? [activityEntry] : [],
        }),
      }).catch(console.error);
    }
  };

  const handleToggleGuardAlert = (guardId: string) => {
    const target = guards.find((g) => g.id === guardId);
    if (!target || target.status === GuardStatus.OFF_DUTY) return;
    const clearing = target.status === GuardStatus.ALERT;

    const updatedGuard: Guard = {
      ...target,
      status: clearing
        ? target.routeId
          ? GuardStatus.ON_PATROL
          : GuardStatus.STATIONARY
        : GuardStatus.ALERT,
      notes: clearing
        ? `Wellness alert cleared at ${formatClockNow()}`
        : `Wellness alert flagged by supervisor at ${formatClockNow()}`,
    };

    setGuards((prev) =>
      prev.map((g) => (g.id === guardId ? updatedGuard : g))
    );

    const activityEntry = appendActivity({
      siteId: target.siteId,
      guardName: target.name,
      callsign: target.callsign,
      type: 'ALERT',
      message: clearing
        ? 'Wellness alert cleared; unit resumed standard status'
        : 'Wellness alert flagged — awaiting radio confirmation',
    });

    void authedFetch('/api/ops/guards/sync', {
      method: 'POST',
      body: JSON.stringify({
        guards: [updatedGuard],
        activityEntries: [activityEntry],
      }),
    }).catch(console.error);
  };

  const handleManualScanCheckpoint = (checkpointId: string) => {
    const cp = checkpoints.find((c) => c.id === checkpointId);
    if (!cp) return;
    const assignedGuard =
      siteGuards.find((g) => g.id === selectedGuardId) ??
      siteGuards.find((g) => g.status !== GuardStatus.OFF_DUTY) ??
      siteGuards[0];

    const updatedCp: Checkpoint = {
      ...cp,
      lastScannedSecAgo: 0,
      lastGuardName: assignedGuard?.name ?? cp.lastGuardName,
      status: CheckpointStatus.VERIFIED,
    };

    setCheckpoints((prev) =>
      prev.map((item) => (item.id === checkpointId ? updatedCp : item))
    );

    const activityEntry = appendActivity({
      siteId: cp.siteId,
      guardName: assignedGuard?.name ?? 'Supervisor',
      callsign: assignedGuard?.callsign ?? 'CMD',
      type: 'CHECKPOINT',
      message: `Manual verification scan logged for ${cp.code} (${cp.label})`,
    });

    if (DEMO_MODE) {
      void authedFetch('/api/ops/checkpoints/scan', {
        method: 'POST',
        body: JSON.stringify({ checkpoint: updatedCp, activityEntry }),
      }).catch(console.error);
    }
  };

  const handleScanComplete = async (submission: CheckpointScanSubmission) => {
    const cp = checkpoints.find((c) => c.id === submission.checkpointId);
    if (!cp) return;

    if (!DEMO_MODE) {
      if (!submission.credential || !submission.method) {
        throw new Error('A valid NFC or QR checkpoint credential is required.');
      }
      const response = await authedFetch(
        `/api/ops/checkpoints/${encodeURIComponent(cp.siteId)}/${encodeURIComponent(cp.id)}/scan`,
        {
          method: 'POST',
          body: JSON.stringify({ credential: submission.credential, method: submission.method }),
        },
      );
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Checkpoint scan was rejected.');
    }

    const timeStr = formatClockNow();
    const guard = guards.find((g) => g.id === submission.guardId);
    const guardName = guard ? guard.name : 'Officer On Duty';

    const updatedCp: Checkpoint = {
      ...cp,
      lastScannedSecAgo: 0,
      lastGuardName: guardName,
      status: CheckpointStatus.VERIFIED,
    };

    setCheckpoints((prev) =>
      prev.map((c) => (c.id === submission.checkpointId ? updatedCp : c))
    );

    if (submission.guardId) {
      setGuards((prev) =>
        prev.map((g) => {
          if (g.id === submission.guardId) {
            return {
              ...g,
              lastCheckInSecAgo: 0,
              notes: `QR Inspection verified at ${timeStr}`,
            };
          }
          return g;
        })
      );
    }

    const checklist = submission.checklist ?? [];
    const passedCount = checklist.filter((r: CheckpointInspectionItem) => r.passed).length;
    const totalCount = checklist.length;
    const gpsNote = submission.gpsVerified
      ? `GPS verified (${Math.round(submission.distanceMeters ?? 0)}m from post)`
      : 'Manual bypass scan';

    const activityEntry = appendActivity({
      siteId: cp.siteId,
      guardName,
      callsign: guard?.callsign ?? 'PATROL',
      type: 'CHECKPOINT',
      message: `QR Scanned ${cp.code} (${cp.label}). Task check: ${passedCount}/${totalCount} passed. ${gpsNote}.${submission.notes ? ` Note: "${submission.notes}"` : ''}`,
    });

    void authedFetch('/api/ops/checkpoints/scan', {
      method: 'POST',
      body: JSON.stringify({ checkpoint: updatedCp, activityEntry }),
    }).catch(console.error);
  };

  const handleAddVisitor = (
    visitorData: Omit<VisitorRecord, 'id' | 'checkedInAt' | 'status'>
  ) => {
    const newVisitor: VisitorRecord = {
      ...visitorData,
      id: `vis-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      siteId: activeSiteId,
      checkedInAt: formatClockNow(),
      status: 'ON_SITE',
    };

    setVisitors((prev) => [newVisitor, ...prev]);
    if (authUser) {
      void authedFetch('/api/ops/visitors', {
        method: 'POST', body: JSON.stringify({ visitor: newVisitor }),
      }).catch(console.error);
    }

    appendActivity({
      siteId: activeSiteId,
      guardName: 'Gatehouse Officer',
      callsign: 'GATE',
      type: 'VISITOR',
      message: `Badge #${newVisitor.badgeNumber} issued to ${newVisitor.visitorName} (${newVisitor.company || 'Private Visitor'}). Visiting: ${newVisitor.hostPerson}.${newVisitor.vehiclePlate ? ` Vehicle: ${newVisitor.vehiclePlate}` : ''}`,
    });
  };

  const handleCheckOutVisitor = (visitorId: string) => {
    const target = visitors.find((v) => v.id === visitorId);
    if (!target) return;

    const checkedOutVisitor: VisitorRecord = {
      ...target, status: 'CHECKED_OUT', checkedOutAt: formatClockNow(),
    };
    setVisitors((prev) => prev.map((v) => v.id === visitorId ? checkedOutVisitor : v));
    if (authUser) {
      void authedFetch('/api/ops/visitors', {
        method: 'POST', body: JSON.stringify({ visitor: checkedOutVisitor }),
      }).catch(console.error);
    }

    appendActivity({
      siteId: activeSiteId,
      guardName: 'Gatehouse Officer',
      callsign: 'GATE',
      type: 'VISITOR',
      message: `Visitor ${target.visitorName} surrendered badge #${target.badgeNumber} and checked out of facility.`,
    });
  };

  const handleDenyVisitor = (visitorId: string, reason?: string) => {
    const target = visitors.find((v) => v.id === visitorId);
    if (!target) return;

    const deniedVisitor: VisitorRecord = {
      ...target,
      status: 'DENIED_ENTRY',
      notes: `${target.notes ? target.notes + ' | ' : ''}Access Denied: ${reason ?? 'Security refusal'}`,
    };
    setVisitors((prev) => prev.map((v) => v.id === visitorId ? deniedVisitor : v));
    if (authUser) {
      void authedFetch('/api/ops/visitors', {
        method: 'POST', body: JSON.stringify({ visitor: deniedVisitor }),
      }).catch(console.error);
    }

    appendActivity({
      siteId: activeSiteId,
      guardName: 'Gate Security',
      callsign: 'GATE',
      type: 'ALERT',
      message: `SECURITY GATE REFUSAL: ${target.visitorName} denied entry. Reason: ${reason ?? 'Security refusal'}`,
    });
  };

  const handleAddPassDown = (
    recordData: Omit<PassDownLogRecord, 'id' | 'loggedAt'>
  ) => {
    const newLog: PassDownLogRecord = {
      ...recordData,
      id: `pdl-${Date.now()}`,
      loggedAt: formatClockNow(),
    };

    setPassDownLogs((prev) => [newLog, ...prev]);
    if (authUser) {
      void authedFetch('/api/ops/pass-downs', {
        method: 'POST', body: JSON.stringify({ record: newLog }),
      }).catch(console.error);
    }

    appendActivity({
      siteId: activeSiteId,
      guardName: recordData.outgoingGuardName,
      callsign: 'SHIFT',
      type: 'PASSDOWN',
      message: `Shift Handoff recorded: ${recordData.outgoingGuardName} -> ${recordData.incomingGuardName}. Keys: ${recordData.keysAccountedFor ? 'OK' : 'ISSUES'}, Radios: ${recordData.radiosAccountedFor ? 'OK' : 'ISSUES'}.`,
    });
  };

  const handleAddArmoryWeapon = (recordData: Omit<ArmoryWeaponRecord, 'id'>) => {
    const newWeapon: ArmoryWeaponRecord = {
      ...recordData,
      id: `weapon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      status: 'IN_ARMORY',
      ballisticsVerified: false,
    };
    setArmoryWeapons((prev) => [...prev, newWeapon]);
    if (authUser) {
      void authedFetch('/api/ops/armory/weapons', {
        method: 'POST', body: JSON.stringify({ weapon: newWeapon }),
      }).catch(console.error);
    }
    appendActivity({
      siteId: recordData.siteId,
      guardName: 'Armory Supervisor',
      callsign: 'ARMORER',
      type: 'ARMORY',
      message: `ARMORY REGISTER: ${newWeapon.weaponType} (SN: ${newWeapon.serialNumber}) added to inventory. Ballistics verification pending.`,
    });
  };

  const handleIssueWeapon = (
    weaponId: string,
    guardId: string,
    rounds: number,
    notes: string
  ) => {
    const targetWeapon = armoryWeapons.find((w) => w.id === weaponId);
    const targetGuard = guards.find((g) => g.id === guardId);
    if (!targetWeapon) return;

    const guardName = targetGuard ? targetGuard.name : 'Officer';

    const issuedWeapon: ArmoryWeaponRecord = {
      ...targetWeapon, status: 'ISSUED', assignedGuardId: guardId,
      assignedGuardName: guardName, ammunitionRounds: rounds,
      issuedAt: formatClockNow(), notes: notes || targetWeapon.notes,
    };
    setArmoryWeapons((prev) => prev.map((w) => w.id === weaponId ? issuedWeapon : w));
    if (authUser) {
      void authedFetch('/api/ops/armory/weapons', {
        method: 'POST', body: JSON.stringify({ weapon: issuedWeapon }),
      }).catch(console.error);
    }

    appendActivity({
      siteId: activeSiteId,
      guardName,
      callsign: targetGuard?.callsign ?? 'ARMORER',
      type: 'ARMORY',
      message: `ARMORY ISSUANCE: ${targetWeapon.weaponType} (SN: ${targetWeapon.serialNumber}) issued to ${guardName} with ${rounds} rounds of ammunition.`,
    });
  };

  const handleReturnWeapon = (
    weaponId: string,
    condition: WeaponCondition,
    notes: string
  ) => {
    const targetWeapon = armoryWeapons.find((w) => w.id === weaponId);
    if (!targetWeapon) return;

    const returnedWeapon: ArmoryWeaponRecord = {
      ...targetWeapon, status: 'IN_ARMORY', assignedGuardId: undefined,
      assignedGuardName: undefined, issuedAt: undefined, condition,
      notes: notes ? `Returned: ${notes}` : targetWeapon.notes,
    };
    setArmoryWeapons((prev) => prev.map((w) => w.id === weaponId ? returnedWeapon : w));
    if (authUser) {
      void authedFetch('/api/ops/armory/weapons', {
        method: 'POST', body: JSON.stringify({ weapon: returnedWeapon }),
      }).catch(console.error);
    }

    appendActivity({
      siteId: activeSiteId,
      guardName: 'Armory Supervisor',
      callsign: 'ARMORER',
      type: 'ARMORY',
      message: `ARMORY RETURN: ${targetWeapon.weaponType} (SN: ${targetWeapon.serialNumber}) returned from ${targetWeapon.assignedGuardName ?? 'Officer'}. Condition: ${condition}.`,
    });
  };

  const handleAddArmoryHandover = (
    recordData: Omit<ArmoryHandoverLog, 'id' | 'loggedAt'>
  ) => {
    const newLog: ArmoryHandoverLog = {
      ...recordData,
      id: `ah-${Date.now()}`,
      loggedAt: formatClockNow(),
    };

    setArmoryHandovers((prev) => [newLog, ...prev]);
    if (authUser) {
      void authedFetch('/api/ops/armory/handovers', {
        method: 'POST', body: JSON.stringify({ handover: newLog }),
      }).catch(console.error);
    }

    appendActivity({
      siteId: activeSiteId,
      guardName: recordData.incomingArmorer,
      callsign: 'ARMORER',
      type: 'ARMORY',
      message: `Shift Armory Handoff completed: ${recordData.outgoingArmorer} -> ${recordData.incomingArmorer}. ${recordData.weaponsAccountedTotal} firearms and ${recordData.ammunitionTotalRounds} rounds audited.`,
    });
  };

  const handleExportBackup = () => {
    const exportData = {
      version: 1,
      exportedAt: new Date().toISOString(),
      activeSiteId,
      sites,
      guards,
      checkpoints,
      incidents,
      activity,
      shifts,
      sensors,
      pushAlerts,
      visitors,
      passDownLogs,
      armoryWeapons,
      armoryHandovers,
      isDark,
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `watchpost-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (backupState: PersistedState) => {
    if (backupState.sites) setSites(backupState.sites);
    if (backupState.activeSiteId) setActiveSiteId(backupState.activeSiteId);
    if (backupState.guards) setGuards(backupState.guards);
    if (backupState.checkpoints) setCheckpoints(backupState.checkpoints);
    if (backupState.incidents) setIncidents(backupState.incidents);
    if (backupState.activity) setActivity(backupState.activity);
    if (backupState.shifts) setShifts(backupState.shifts);
    if (backupState.sensors) setSensors(backupState.sensors);
    if (backupState.pushAlerts) setPushAlerts(backupState.pushAlerts);
    if (backupState.visitors) setVisitors(backupState.visitors);
    if (backupState.passDownLogs) setPassDownLogs(backupState.passDownLogs);
    if (backupState.armoryWeapons) setArmoryWeapons(backupState.armoryWeapons);
    if (backupState.armoryHandovers) setArmoryHandovers(backupState.armoryHandovers);
    if (typeof backupState.isDark === 'boolean') setIsDark(backupState.isDark);

    if (authUser) {
      // An authenticated restore is a deliberate server-side workspace replacement.
      // Never write authenticated records into the shared demo localStorage cache.
      void authedFetch('/api/ops/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ workspace: backupState, reset: true }),
      }).catch(console.error);
      void saveUserWorkspacePrefs(authUser.uid, {
        activeSiteId: backupState.activeSiteId,
        isDark: backupState.isDark,
      }).catch(console.error);
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(backupState));
      } catch {
        // Ignore storage quota or availability errors.
      }
    }
  };

  const handleTriggerSampleOverdue = () => {
    const candidate = siteGuards.find(
      (g) =>
        g.status === GuardStatus.ON_PATROL ||
        g.status === GuardStatus.STATIONARY
    );
    if (!candidate) return;

    const updatedGuard: Guard = {
      ...candidate,
      lastCheckInSecAgo: candidate.checkInIntervalSec + 45,
      status: GuardStatus.OVERDUE_CHECKIN,
      notes: 'Missed scheduled 15m check-in window.',
    };

    setGuards((prev) =>
      prev.map((g) => (g.id === candidate.id ? updatedGuard : g))
    );
    setSelectedGuardId(candidate.id);
    setSelectedCheckpointId(null);

    const activityEntry = appendActivity({
      siteId: candidate.siteId,
      guardName: candidate.name,
      callsign: candidate.callsign,
      type: 'ALERT',
      message: `Check-in timer exceeded for ${candidate.callsign}`,
    });

    void authedFetch('/api/ops/guards/sync', {
      method: 'POST',
      body: JSON.stringify({
        guards: [updatedGuard],
        activityEntries: [activityEntry],
      }),
    }).catch(console.error);
  };

  const handleTriggerSampleBreach = () => {
    const armed = siteSensors.filter((s) => s.armed);
    if (armed.length === 0) return;
    const pick = armed[Math.floor(Math.random() * armed.length)];
    triggerSensorAlert(pick.id);
  };

  const handleCreateIncident = (payload: {
    title: string;
    zone: string;
    severity: IncidentSeverity;
    reportedAt: string;
    assignedGuardId: string;
    description: string;
    photoEvidence: IncidentPhoto[];
  }) => {
    const assignedGuard =
      guards.find((g) => g.id === payload.assignedGuardId) ?? siteGuards[0];
    const nextNum = 205 + incidents.length;
    const coords = assignedGuard?.position ?? { x: 400, y: 250 };

    const newIncident: Incident = {
      id: `INC-${nextNum}`,
      siteId: activeSiteId,
      title: payload.title,
      zone: payload.zone,
      x: Math.min(740, Math.max(60, coords.x + 18)),
      y: Math.min(440, Math.max(60, coords.y - 18)),
      severity: payload.severity,
      status: IncidentStatus.OPEN,
      reportedAt: payload.reportedAt,
      assignedGuardId: assignedGuard?.id ?? '',
      assignedGuardName: assignedGuard?.name ?? 'Dispatch Officer',
      description: payload.description,
      photoEvidence: payload.photoEvidence,
    };

    setIncidents((prev) => [newIncident, ...prev]);

    const activityEntry = appendActivity({
      siteId: activeSiteId,
      guardName: assignedGuard?.name ?? 'Dispatch Officer',
      callsign: assignedGuard?.callsign ?? 'CMD',
      type: 'INCIDENT',
      message: `Logged ${newIncident.id} (${payload.severity}): ${payload.title}${
        payload.photoEvidence.length > 0
          ? ` [${payload.photoEvidence.length} photo${
              payload.photoEvidence.length > 1 ? 's' : ''
            }]`
          : ''
      }`,
    });
    setIncidentPrefill(null);

    void authedFetch('/api/ops/incidents', {
      method: 'POST',
      body: JSON.stringify({ incident: newIncident, activityEntry }),
    }).catch(console.error);
  };

  const handleUpdateIncidentStatus = (
    incidentId: string,
    nextStatus: IncidentStatus,
    resolutionNote?: string
  ) => {
    setIncidents((prev) =>
      prev.map((inc) =>
        inc.id === incidentId
          ? {
              ...inc,
              status: nextStatus,
              resolutionNote: resolutionNote ?? inc.resolutionNote,
            }
          : inc
      )
    );

    void authedFetch(`/api/ops/incidents/${encodeURIComponent(incidentId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus, resolutionNote }),
    }).catch(console.error);
  };

  const handleAcknowledgeAlert = (alertId: string) => {
    const targetAlert = pushAlerts.find((a) => a.id === alertId);
    if (!targetAlert) return;

    const updatedAlert: PushAlert = {
      ...targetAlert,
      status: 'ACKNOWLEDGED',
      acknowledgedByCallsigns:
        targetAlert.acknowledgedByCallsigns.length > 0
          ? targetAlert.acknowledgedByCallsigns
          : targetAlert.targetGuardCallsigns.slice(0, 1),
    };

    setPushAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? updatedAlert : a))
    );

    const activityEntry = appendActivity({
      siteId: targetAlert.siteId,
      guardName: 'Patrol Response',
      callsign: targetAlert.targetGuardCallsigns[0] ?? 'CMD',
      type: 'DISPATCH',
      message: `Acknowledged ${targetAlert.sensorCode} push alert in ${targetAlert.zone}`,
    });

    void authedFetch('/api/ops/alerts', {
      method: 'POST',
      body: JSON.stringify({ alert: updatedAlert, activityEntry }),
    }).catch(console.error);
  };

  const handleDismissAlert = (alertId: string) => {
    const targetAlert = pushAlerts.find((a) => a.id === alertId);
    if (!targetAlert) return;
    const updatedAlert: PushAlert = { ...targetAlert, status: 'DISMISSED' };
    setPushAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? updatedAlert : a))
    );

    void authedFetch('/api/ops/alerts', {
      method: 'POST',
      body: JSON.stringify({ alert: updatedAlert }),
    }).catch(console.error);
  };

  const handleConvertAlertToIncident = (alert: PushAlert) => {
    setIncidentDefaultGuardId(alert.targetGuardIds[0] ?? null);
    setIncidentPrefill({
      title: alert.title,
      zone: alert.zone,
      severity:
        alert.severity === 'CRITICAL'
          ? IncidentSeverity.CRITICAL
          : IncidentSeverity.HIGH,
      description: `${alert.message} Sensor ${alert.sensorCode} triggered at ${alert.detectedAt}.`,
      assignedGuardId: alert.targetGuardIds[0],
    });
    setIncidentModalOpen(true);
  };

  const handleUpdateShiftStatus = (shiftId: string, nextStatus: ShiftStatus) => {
    const targetShift = shifts.find((s) => s.id === shiftId);
    if (!targetShift) return;
    const updatedShift: ShiftAssignment = { ...targetShift, status: nextStatus };

    setShifts((prev) =>
      prev.map((sh) => (sh.id === shiftId ? updatedShift : sh))
    );

    let updatedGuard: Guard | undefined;
    setGuards((prev) =>
      prev.map((g) => {
        if (g.id !== targetShift.guardId) return g;
        if (nextStatus === 'ACTIVE') {
          updatedGuard = {
            ...g,
            status: g.routeId ? GuardStatus.ON_PATROL : GuardStatus.STATIONARY,
            lastCheckInSecAgo: 0,
            notes: `Clocked in for ${targetShift.shiftName} shift at ${formatClockNow()}`,
          };
          return updatedGuard;
        }
        if (nextStatus === 'COMPLETED') {
          updatedGuard = {
            ...g,
            status: GuardStatus.OFF_DUTY,
            notes: `Completed ${targetShift.shiftName} shift at ${formatClockNow()}`,
          };
          return updatedGuard;
        }
        return g;
      })
    );

    void authedFetch('/api/ops/shifts', {
      method: 'PATCH',
      body: JSON.stringify({ shift: updatedShift, guard: updatedGuard }),
    }).catch(console.error);
  };

  const handleSaveShiftSchedule = async (shift: ShiftAssignment) => {
    if (!DEMO_MODE) {
      const response = await authedFetch('/api/ops/shifts', {
        method: 'PATCH',
        body: JSON.stringify({ shift }),
      });
      if (!response.ok) throw new Error('Unable to save the roster dates.');
    }
    setShifts(current => current.map(item => item.id === shift.id ? shift : item));
  };

  const handleRequestBrowserPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserPushPermission(perm);
    } catch {
      setBrowserPushPermission('denied');
    }
  };

  const handleUpdateSite = async (
    siteId: SiteId,
    updates: {
      name: string;
      address: string;
      timezoneLabel: string;
      latitude?: number;
      longitude?: number;
      zoneOptions: string[];
      patrolRoutes?: SiteConfig['patrolRoutes'];
    }
  ) => {
    const existing = sites[siteId];
    if (!existing) throw new Error('Site no longer exists.');
    const updatedSite: SiteConfig = { ...existing, ...updates };
    if (!DEMO_MODE) {
      const response = await authedFetch('/api/ops/sites', {
        method: 'PUT',
        body: JSON.stringify({ site: updatedSite }),
      });
      if (!response.ok) throw new Error('Site changes could not be saved (HTTP ' + response.status + ').');
    }
    setSites((prev) => ({ ...prev, [siteId]: updatedSite }));
  };

  const handleAddCheckpoint = async (
    siteId: SiteId,
    payload: { code: string; label: string; zone: string; intervalSec: number }
  ) => {
    const site = sites[siteId];
    if (!site) throw new Error('Site no longer exists.');
    const newCheckpoint: Checkpoint = {
      id: `cp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      code: payload.code,
      label: payload.label,
      zone: payload.zone,
      siteId,
      x: 400,
      y: 250,
      lastScannedSecAgo: 24 * 3600,
      lastVerifiedScanAt: null,
      intervalSec: payload.intervalSec,
      lastGuardName: 'Not yet scanned',
      status: CheckpointStatus.DUE_SOON,
    };
    if (!DEMO_MODE) {
      const response = await authedFetch('/api/ops/sites', {
        method: 'PUT',
        body: JSON.stringify({ site, starterCheckpoints: [newCheckpoint] }),
      });
      if (!response.ok) {
        throw new Error('Checkpoint could not be saved (HTTP ' + response.status + ').');
      }
    }
    setCheckpoints((prev) => [...prev, newCheckpoint]);
  };

  const handleAddGuard = async (
    siteId: SiteId,
    payload: { name: string; cardUid: string; post: string }
  ) => {
    const site = sites[siteId];
    if (!site) throw new Error('Site no longer exists.');
    const siteGuardCount = guards.filter((g) => g.siteId === siteId).length;
    const initials = payload.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
    const newGuard: Guard = {
      id: `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      callsign: `G-${siteGuardCount + 1}`,
      name: payload.name,
      badgeId: `WP-${4700 + guards.length}`,
      role: 'Site Patrol Officer',
      siteId,
      post: payload.post || site.zoneOptions[0] || 'Unassigned',
      initials: initials || payload.name.slice(0, 2).toUpperCase(),
      status: GuardStatus.OFF_DUTY,
      routeId: null,
      waypointIndex: 0,
      segmentProgress: 0,
      position: { x: 400, y: 250 },
      cardUid: payload.cardUid,
      batteryPct: 100,
      radioDbm: -50,
      lastCheckInSecAgo: 0,
      checkInIntervalSec: 900,
      shiftWindow: 'Not yet scheduled',
      notes: `Registered with card ${payload.cardUid}.`,
    };
    if (!DEMO_MODE) {
      const response = await authedFetch('/api/ops/guards/sync', {
        method: 'POST',
        body: JSON.stringify({ guards: [newGuard] }),
      });
      if (!response.ok) {
        throw new Error('Guard could not be saved (HTTP ' + response.status + ').');
      }
    }
    setGuards((prev) => [...prev, newGuard]);
  };

  const handleCreateSite = (payload: {
    name: string;
    address: string;
    timezoneLabel: string;
    latitude?: number;
    longitude?: number;
    zoneOptions: string[];
  }) => {
    const newId = `site-${Date.now().toString(36)}`;
    const primaryZone = payload.zoneOptions[0] ?? 'Main Gate';
    const secondaryZone = payload.zoneOptions[1] ?? 'Perimeter';

    const newSite: SiteConfig = {
      id: newId,
      name: payload.name,
      address: payload.address,
      timezoneLabel: payload.timezoneLabel,
      latitude: payload.latitude,
      longitude: payload.longitude,
      buildings: [
        {
          id: `${newId}-b1`,
          label: `${payload.name} Main Building`,
          x: 140,
          y: 110,
          width: 320,
          height: 180,
          kind: 'warehouse',
        },
        {
          id: `${newId}-b2`,
          label: primaryZone,
          x: 350,
          y: 405,
          width: 110,
          height: 48,
          kind: 'gatehouse',
        },
        {
          id: `${newId}-b3`,
          label: secondaryZone,
          x: 510,
          y: 140,
          width: 170,
          height: 150,
          kind: 'parking',
        },
      ],
      gates: [
        {
          id: `${newId}-g1`,
          label: primaryZone,
          x: 405,
          y: 468,
          orientation: 'horizontal',
        },
      ],
      patrolRoutes: [
        {
          id: `${newId}-loop`,
          name: 'Perimeter Patrol Loop',
          waypoints: [
            { x: 90, y: 75 },
            { x: 710, y: 75 },
            { x: 710, y: 380 },
            { x: 90, y: 380 },
          ],
        },
      ],
      zoneOptions: payload.zoneOptions,
    };

    const guardId = `g-${Date.now().toString(36)}`;
    const callsign = `S-${allSitesList.length + 1}1`;

    const starterGuard: Guard = {
      id: guardId,
      callsign,
      name: 'Alex Rivera',
      badgeId: `WP-${4700 + guards.length}`,
      role: 'Site Patrol Officer',
      siteId: newId,
      post: primaryZone,
      initials: 'AR',
      status: GuardStatus.ON_PATROL,
      routeId: `${newId}-loop`,
      waypointIndex: 0,
      segmentProgress: 0.1,
      position: { x: 150, y: 75 },
      batteryPct: 95,
      radioDbm: -56,
      lastCheckInSecAgo: 60,
      checkInIntervalSec: 900,
      shiftWindow: '22:00–06:00',
      notes: `Assigned to ${payload.name}.`,
    };

    const starterCheckpoints: Checkpoint[] = [
      {
        id: `cp-${newId}-1`,
        code: 'CP-01',
        label: `${primaryZone} Entry`,
        zone: primaryZone,
        siteId: newId,
        x: 405,
        y: 380,
        lastScannedSecAgo: 180,
        intervalSec: 1800,
        lastGuardName: starterGuard.name,
        status: CheckpointStatus.VERIFIED,
      },
      {
        id: `cp-${newId}-2`,
        code: 'CP-02',
        label: `${secondaryZone} Corner`,
        zone: secondaryZone,
        siteId: newId,
        x: 710,
        y: 75,
        lastScannedSecAgo: 420,
        intervalSec: 1800,
        lastGuardName: starterGuard.name,
        status: CheckpointStatus.VERIFIED,
      },
    ];

    const starterSensor: SensorNode = {
      id: `sen-${newId}-1`,
      code: 'PB-01',
      label: `${secondaryZone} Perimeter Sensor`,
      type: 'PERIMETER_BREACH',
      zone: secondaryZone,
      siteId: newId,
      x: 710,
      y: 220,
      armed: true,
    };

    const starterShift: ShiftAssignment = {
      id: `sh-${newId}-1`,
      siteId: newId,
      shiftName: 'Night',
      window: '22:00–06:00',
      post: primaryZone,
      guardId,
      guardName: starterGuard.name,
      callsign,
      status: 'ACTIVE',
    };

    // Demo sites may include illustrative starter records. Authenticated sites
    // must begin empty so no fabricated guard, checkpoint, sensor or shift is
    // presented as real company activity.
    const starterGuards = authUser ? [] : [starterGuard];
    const initialCheckpoints = authUser ? [] : starterCheckpoints;
    const starterSensors = authUser ? [] : [starterSensor];
    const starterShifts = authUser ? [] : [starterShift];

    setSites((prev) => ({ ...prev, [newId]: newSite }));
    if (starterGuards.length) setGuards((prev) => [...prev, ...starterGuards]);
    if (initialCheckpoints.length) setCheckpoints((prev) => [...prev, ...initialCheckpoints]);
    if (starterSensors.length) setSensors((prev) => [...prev, ...starterSensors]);
    if (starterShifts.length) setShifts((prev) => [...prev, ...starterShifts]);
    setActiveSiteId(newId);
    setSelectedGuardId(authUser ? null : guardId);
    setSelectedCheckpointId(null);

    void authedFetch('/api/ops/sites', {
      method: 'PUT',
      body: JSON.stringify({
        site: newSite,
        starterGuards,
        starterCheckpoints: initialCheckpoints,
        starterSensors,
        starterShifts,
      }),
    }).catch(console.error);

    if (authUser) {
      void saveUserWorkspacePrefs(authUser.uid, { activeSiteId: newId }).catch(console.error);
    }
  };

  const handleFetchSiteBriefing = async (coords?: {
    latitude: number;
    longitude: number;
  }) => {
    const res = await authedFetch('/api/maps/grounding', {
      method: 'POST',
      body: JSON.stringify({
        siteId: activeSite.id,
        siteName: activeSite.name,
        address: activeSite.address,
        latitude: coords?.latitude ?? activeSite.latitude,
        longitude: coords?.longitude ?? activeSite.longitude,
        queryType: 'site_intelligence',
      }),
    });
    const briefing = (await res.json()) as SiteMapsBriefing;
    setSiteBriefings((prev) => ({ ...prev, [activeSite.id]: briefing }));
    if (authUser) await saveSiteBriefingToFirestore(authUser.uid, briefing);
  };

  const handleVerifyAddressWithMaps = async (payload: {
    siteName: string;
    address: string;
    latitude?: number;
    longitude?: number;
  }): Promise<SiteMapsBriefing> => {
    const res = await authedFetch('/api/maps/grounding', {
      method: 'POST',
      body: JSON.stringify({
        siteName: payload.siteName,
        address: payload.address,
        latitude: payload.latitude,
        longitude: payload.longitude,
        queryType: 'verify_location',
      }),
    });
    return (await res.json()) as SiteMapsBriefing;
  };

  const handleResetDemo = () => {
    // Demo fixtures must never be uploaded into an authenticated company workspace.
    if (authUser) return;
    localStorage.removeItem(STORAGE_KEY);
    const defaults = getDefaultState();
    setSites(defaults.sites);
    setActiveSiteId(defaults.activeSiteId);
    setGuards(defaults.guards);
    setCheckpoints(defaults.checkpoints);
    setIncidents(defaults.incidents);
    setActivity(defaults.activity);
    setShifts(defaults.shifts);
    setSensors(defaults.sensors);
    setPushAlerts(defaults.pushAlerts);
    setVisitors(defaults.visitors);
    setPassDownLogs(defaults.passDownLogs);
    setArmoryWeapons(defaults.armoryWeapons);
    setArmoryHandovers(defaults.armoryHandovers);
    setSelectedGuardId('g-1');
    setSelectedCheckpointId(null);

  };

  const handleToggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (authUser) {
      void saveUserWorkspacePrefs(authUser.uid, { isDark: nextDark }).catch(console.error);
    }
  };

  const handleToggleAutoSensorSim = () => {
    const nextAuto = !autoSensorSim;
    setAutoSensorSim(nextAuto);
    if (authUser) {
      void saveUserWorkspacePrefs(authUser.uid, { autoSensorSim: nextAuto }).catch(console.error);
    }
  };

  const handleToggleSensorArmed = (sensorId: string) => {
    const target = sensors.find((s) => s.id === sensorId);
    if (!target) return;
    const updated: SensorNode = { ...target, armed: !target.armed };
    setSensors((prev) => prev.map((s) => (s.id === sensorId ? updated : s)));
    void authedFetch('/api/ops/sensors', {
      method: 'PATCH',
      body: JSON.stringify({ sensor: updated }),
    }).catch(console.error);
  };

  const handleSaveActiveSiteLocation = (updates: {
    latitude: number;
    longitude: number;
    address?: string;
  }) => {
    handleUpdateSite(activeSite.id, {
      name: activeSite.name,
      address: updates.address?.trim() || activeSite.address,
      timezoneLabel: activeSite.timezoneLabel,
      latitude: updates.latitude,
      longitude: updates.longitude,
      zoneOptions: activeSite.zoneOptions,
    });
  };

  const handleSignOut = () => {
    idTokenRef.current = null;
    void signOut(auth);
  };

  const chooseAssignedSite = (site: AssignedGatehouseSite) => {
    setAssignedGatehouseSite(null); setAssignedGuardSite(null);
    if (site.role === 'gatehouse_operator') setAssignedGatehouseSite(site);
    else setAssignedGuardSite(site as AssignedGuardSite);
  };
  const switchAssignedSite = () => { setAssignedGatehouseSite(null); setAssignedGuardSite(null); };

  if (authUser && assignedSiteOptions.length > 1 && !assignedGatehouseSite && !assignedGuardSite) {
    return <main className="min-h-screen bg-slate-50 p-5 dark:bg-slate-950"><section className="mx-auto max-w-xl rounded-2xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"><p className="text-xs font-semibold uppercase tracking-wider text-blue-600">Watchpost · Assigned access</p><h1 className="mt-2 text-2xl font-bold">Choose your site</h1><p className="mt-2 text-sm text-slate-500">Select the site you are working at. Your access remains limited to the selected assignment.</p><div className="mt-5 space-y-3">{assignedSiteOptions.map((site) => <button key={site.sitePk} type="button" onClick={() => chooseAssignedSite(site)} className="flex w-full items-center justify-between rounded-xl border p-4 text-left hover:border-blue-500 hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-slate-800"><span><strong className="block">{site.name}</strong><span className="text-sm text-slate-500">{site.address}</span></span><span className="ml-3 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold dark:bg-slate-800">{site.role.replaceAll('_', ' ')}</span></button>)}</div><button type="button" onClick={handleSignOut} className="mt-5 text-sm text-slate-500 underline">Sign out</button></section></main>;
  }

  if (!SUPERVISOR_ONLY && assignedGatehouseSite && authUser) {
    return <AssignedGatehousePortal key={JSON.stringify([authUser?.uid, assignedGatehouseSite.companyId, assignedGatehouseSite.sitePk])} assignedSite={assignedGatehouseSite} authedFetch={authedFetch} onSignOut={handleSignOut} onSwitchSite={assignedSiteOptions.length > 1 ? switchAssignedSite : undefined} />;
  }
  if (assignedGuardSite && authUser && (!SUPERVISOR_ONLY || assignedGuardSite.role === 'site_supervisor')) {
    return <AssignedGuardPortal key={JSON.stringify([authUser?.uid, assignedGuardSite.companyId, assignedGuardSite.sitePk])} actorUid={authUser?.uid ?? ''} assignedSite={assignedGuardSite} authedFetch={authedFetch} onSignOut={handleSignOut} onSwitchSite={assignedSiteOptions.length > 1 ? switchAssignedSite : undefined} />;
  }

  // Never render the management console from a supervisor entry point.
  if (SUPERVISOR_ONLY) {
    return <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center"><h1 className="text-xl font-bold">Supervisor workspace unavailable</h1><p>Only verified supervisor assignments can open this portal.</p><button type="button" onClick={() => window.location.reload()}>Retry</button><button type="button" onClick={() => void signOut(auth)}>Sign out</button></main>;
  }

  return (
    <GoogleMapsProvider
      isAuthenticated={Boolean(authUser)}
      authedFetch={authedFetch}
    >
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        {DEMO_MODE && (
          <div className="bg-amber-100 border-b border-amber-300 px-4 py-2 text-center text-xs font-semibold text-amber-950 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-200">
            DEMO PREVIEW — sample data only; changes stay in this browser and are not saved to a company database.
          </div>
        )}
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        <div className="flex-1 flex min-w-0">
          <Sidebar
            sites={allSitesList}
            activeSiteId={activeSiteId}
            onSelectSite={handleSelectSite}
            onOpenManageSites={() => setManageSitesModalOpen(true)}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            openIncidentCount={openIncidentCount}
            activeAlertCount={activeAlertCount}
            overdueCount={overdueGuardCount}
            isSimulating={isSimulating}
            onToggleSimulation={() => setIsSimulating((s) => !s)}
            onResetDemo={handleResetDemo}
            allowDemoReset={!authUser}
            isAuthenticated={!!authUser}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
            operatorName={authUser?.displayName}
            operatorEmail={authUser?.email}
            onSignOut={handleSignOut}
            onSiteVisitorCount={onSiteVisitorCount}
            onOpenCloudSync={() => setCloudSyncModalOpen(true)}
          />

          <div className="flex-1 min-w-0 flex flex-col">
            <TopBar
              siteName={activeSite.name}
              activeTab={activeTab}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onOpenCheckInModal={() => setCheckInModalOpen(true)}
              onOpenIncidentModal={() => {
                setIncidentDefaultGuardId(selectedGuardId);
                setIncidentPrefill(null);
                setIncidentModalOpen(true);
              }}
              onOpenScannerModal={() => {
                setScannerCheckpointId(null);
                setQrScannerModalOpen(true);
              }}
              onOpenCloudSync={() => setCloudSyncModalOpen(true)}
            />

            <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
              {activeTab === 'live' && (
                <LiveOperationsView
                  site={activeSite}
                  guards={siteGuards}
                  checkpoints={siteCheckpoints}
                  incidents={siteIncidents}
                  pushAlerts={sitePushAlerts}
                  activity={siteActivity}
                  siteBriefing={siteBriefings[activeSite.id]}
                  isSimulating={isSimulating}
                  selectedGuardId={selectedGuardId}
                  selectedCheckpointId={selectedCheckpointId}
                  onSelectGuard={(id) => {
                    setSelectedGuardId(id);
                    setSelectedCheckpointId(null);
                  }}
                  onSelectCheckpoint={(id) => {
                    setSelectedCheckpointId(id);
                    setSelectedGuardId(null);
                  }}
                  onSelectIncident={() => setActiveTab('incidents')}
                  onVerifyCheckIn={handleVerifyCheckIn}
                  onToggleAlert={handleToggleGuardAlert}
                  onLogIncidentForGuard={(guardId) => {
                    setIncidentDefaultGuardId(guardId);
                    setIncidentPrefill(null);
                    setIncidentModalOpen(true);
                  }}
                  onManualScanCheckpoint={handleManualScanCheckpoint}
                  onTriggerSampleOverdue={handleTriggerSampleOverdue}
                  onTriggerSampleBreach={handleTriggerSampleBreach}
                  showDemoControls={!authUser}
                  onFetchSiteBriefing={handleFetchSiteBriefing}
                  onSaveSiteLocation={handleSaveActiveSiteLocation}
                />
              )}

          {activeTab === 'roster' && (
            <GuardRosterView
              siteName={activeSite.name}
              guards={siteGuards}
              routes={activeSite.patrolRoutes}
              onVerifyCheckIn={handleVerifyCheckIn}
              onToggleAlert={handleToggleGuardAlert}
              onAssignRoute={handleAssignGuardRoute}
              onUpdateCardUid={handleUpdateGuardCardUid}
              onInspectOnMap={(guardId) => {
                setSelectedGuardId(guardId);
                setSelectedCheckpointId(null);
                setActiveTab('live');
              }}
            />
          )}

          {activeTab === 'checkpoints' && (
            <CheckpointsView
              site={activeSite}
              authedFetch={authedFetch}
              demoMode={DEMO_MODE}
              checkpoints={siteCheckpoints}
              onUpdateInterval={handleUpdateCheckpointInterval}
              onManualScanCheckpoint={handleManualScanCheckpoint}
              onOpenQrPrintModal={() => setQrPrintModalOpen(true)}
              onOpenScannerModal={(cpId) => {
                setScannerCheckpointId(cpId ?? null);
                setQrScannerModalOpen(true);
              }}
            />
          )}

          {activeTab === 'vehicles' && <VehiclesView site={activeSite} authedFetch={authedFetch} demoMode={DEMO_MODE} />}

          {activeTab === 'gatehouse' && <GatehouseView site={activeSite} visitors={siteVisitors} onAddVisitor={handleAddVisitor} onCheckOutVisitor={handleCheckOutVisitor} authedFetch={authedFetch} demoMode={DEMO_MODE} />}

          {activeTab === 'visitors' && (
            <VisitorsView
              site={activeSite}
              visitors={siteVisitors}
              onAddVisitor={handleAddVisitor}
              onCheckOutVisitor={handleCheckOutVisitor}
              onDenyVisitor={handleDenyVisitor}
            />
          )}

          {activeTab === 'passdown' && (
            <PassDownView
              site={activeSite}
              guards={siteGuards}
              passDownLogs={sitePassDownLogs}
              onAddPassDown={handleAddPassDown}
            />
          )}

          {activeTab === 'armory' && (
            <ArmoryView
              site={activeSite}
              weapons={armoryWeapons}
              handovers={armoryHandovers.filter((h) => h.siteId === activeSiteId)}
              guards={siteGuards}
              onIssueWeapon={handleIssueWeapon}
              onReturnWeapon={handleReturnWeapon}
              onAddArmoryHandover={handleAddArmoryHandover}
              onAddWeapon={handleAddArmoryWeapon}
            />
          )}

          {activeTab === 'alerts' && (
            <PushAlertsView
              siteName={activeSite.name}
              sensors={siteSensors}
              alerts={sitePushAlerts}
              guards={siteGuards}
              browserPushPermission={browserPushPermission}
              autoSensorSim={autoSensorSim}
              onRequestBrowserPush={handleRequestBrowserPush}
              onToggleSensorArmed={handleToggleSensorArmed}
              onToggleAutoSensorSim={handleToggleAutoSensorSim}
              onTriggerSensorAlert={triggerSensorAlert}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onDismissAlert={handleDismissAlert}
              onConvertToIncident={handleConvertAlertToIncident}
            />
          )}

          {activeTab === 'incidents' && (
            <IncidentsView
              siteName={activeSite.name}
              incidents={siteIncidents}
              onOpenLogIncident={() => {
                setIncidentDefaultGuardId(selectedGuardId);
                setIncidentPrefill(null);
                setIncidentModalOpen(true);
              }}
              onUpdateIncidentStatus={handleUpdateIncidentStatus}
            />
          )}

          {activeTab === 'shifts' && (
            <ShiftsView
              siteName={activeSite.name}
              shifts={siteShifts}
              onUpdateShiftStatus={handleUpdateShiftStatus}
              onSaveShiftSchedule={handleSaveShiftSchedule}
            />
          )}

          {activeTab === 'organisation' && authUser && (
            <OrganisationView sites={allSitesList} authFetch={authedFetch} />
          )}

          {activeTab === 'control-room' && authUser && (
            <ControlRoomView authFetch={authedFetch} />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              activeSite={activeSite}
              allSites={allSitesList}
              guards={guards}
              checkpoints={checkpoints}
              incidents={incidents}
              shifts={shifts}
              pushAlerts={pushAlerts}
              activity={activity}
              visitors={visitors}
              passDownLogs={passDownLogs}
            />
          )}
        </main>
      </div>
      </div>

      {/* Real-time Push Alert Toast Overlay */}
      <PushAlertBanner
        alerts={sitePushAlerts}
        onAcknowledge={handleAcknowledgeAlert}
        onDismiss={handleDismissAlert}
        onConvertToIncident={handleConvertAlertToIncident}
      />

      {/* Modals */}
      <LogIncidentModal
        isOpen={incidentModalOpen}
        site={activeSite}
        guards={siteGuards}
        defaultGuardId={incidentDefaultGuardId}
        prefill={incidentPrefill}
        onClose={() => {
          setIncidentModalOpen(false);
          setIncidentPrefill(null);
        }}
        onSubmit={handleCreateIncident}
      />

      <DispatchCheckInModal
        isOpen={checkInModalOpen}
        site={activeSite}
        guards={siteGuards}
        onClose={() => setCheckInModalOpen(false)}
        onDispatchCheckIn={handleDispatchCheckIn}
      />

      <ManageSitesModal
        isOpen={manageSitesModalOpen}
        sites={allSitesList}
        checkpoints={checkpoints}
        activeSiteId={activeSiteId}
        onClose={() => setManageSitesModalOpen(false)}
        onUpdateSite={handleUpdateSite}
        onCreateSite={handleCreateSite}
        onAddCheckpoint={handleAddCheckpoint}
        onAddGuard={handleAddGuard}
        onVerifyAddressWithMaps={handleVerifyAddressWithMaps}
      />

      {qrPrintModalOpen && (
        <CheckpointQrPrintModal
          site={activeSite}
          checkpoints={siteCheckpoints}
          onClose={() => setQrPrintModalOpen(false)}
        />
      )}

      {qrScannerModalOpen && DEMO_MODE && (
        <CheckpointScannerModal
          site={activeSite}
          checkpoints={siteCheckpoints}
          guards={siteGuards}
          preselectedCheckpointId={scannerCheckpointId}
          onScanComplete={handleScanComplete}
          onClose={() => {
            setQrScannerModalOpen(false);
            setScannerCheckpointId(null);
          }}
        />
      )}

      {qrScannerModalOpen && !DEMO_MODE && (
        <SecureCheckpointScannerModal
          site={activeSite}
          checkpoints={siteCheckpoints}
          guards={siteGuards}
          preselectedCheckpointId={scannerCheckpointId}
          onScanComplete={handleScanComplete}
          onClose={() => {
            setQrScannerModalOpen(false);
            setScannerCheckpointId(null);
          }}
        />
      )}

      {cloudSyncModalOpen && (
        <CloudSyncStatusModal
          authUser={authUser}
          lastSavedAt={lastSavedAt}
          onManualSync={async () => {
            setLastSavedAt(formatClockNow());
          }}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onResetToDefaults={handleResetDemo}
          onClose={() => setCloudSyncModalOpen(false)}
        />
      )}

      <OfflineIndicator />
      </div>
    </GoogleMapsProvider>
  );
}
