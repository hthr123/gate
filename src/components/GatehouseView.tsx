import { useMemo, useState } from 'react';
import { CarFront, CheckCircle2, DoorOpen, LogIn, LogOut, PhoneCall, Search, UserRoundPlus, Users } from 'lucide-react';
import type { SiteConfig, VisitorPurpose, VisitorRecord } from '../types';

interface GateVehicle {
  id: number; plateNumber: string; make: string; model: string; colour: string;
  registeredOwner: string; organisation: string | null; authorisedDrivers: string[];
  status: 'active' | 'suspended' | 'expired'; validFrom: string | null; validUntil: string | null;
}
interface Props {
  site: SiteConfig;
  visitors: VisitorRecord[];
  onAddVisitor: (visitor: Omit<VisitorRecord, 'id' | 'checkedInAt' | 'status'>) => void | Promise<void>;
  onCheckOutVisitor: (visitorId: string) => void | Promise<void>;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  demoMode?: boolean;
  vehicleLookupUrl?: string;
  vehicleMovementUrl?: string;
}
const inputClass = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-3 text-base text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500';
const actionClass = 'inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50';
export function GatehouseView({ site, visitors, onAddVisitor, onCheckOutVisitor, authedFetch, demoMode = false, vehicleLookupUrl, vehicleMovementUrl }: Props) {
  const [plate, setPlate] = useState('');
  const [driver, setDriver] = useState('');
  const [driverVerified, setDriverVerified] = useState(false);
  const [host, setHost] = useState('');
  const [purpose, setPurpose] = useState('');
  const [vehicle, setVehicle] = useState<GateVehicle | null>(null);
  const [vehicleChecked, setVehicleChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [visitorName, setVisitorName] = useState('');
  const [visitorCompany, setVisitorCompany] = useState('');
  const [visitorPurpose, setVisitorPurpose] = useState<VisitorPurpose>('client_guest');
  const [visitorHost, setVisitorHost] = useState('');
  const [receptionContactName, setReceptionContactName] = useState('');
  const [visitorPlate, setVisitorPlate] = useState('');
  const [visitorNotes, setVisitorNotes] = useState('');
  const currentVisitors = useMemo(() => visitors.filter(v => v.siteId === site.id && v.status === 'ON_SITE'), [visitors, site.id]);

  const lookupVehicle = async () => {
    setBusy(true); setError(''); setMessage(''); setVehicle(null); setVehicleChecked(false);
    try {
      const response = await authedFetch((vehicleLookupUrl ?? ('/api/ops/vehicles/' + encodeURIComponent(site.id))) + '?search=' + encodeURIComponent(plate));
      const data = await response.json() as { vehicles?: GateVehicle[] };
      const normal = plate.trim().toUpperCase().replace(/[\s-]+/g, '');
      const match = (data.vehicles ?? []).find(v => v.plateNumber.trim().toUpperCase().replace(/[\s-]+/g, '') === normal);
      setVehicle(match ?? null); setVehicleChecked(true);
      if (match) setMessage(match.status === 'active' ? 'Vehicle found in this site register. Verify the driver before entry.' : 'Vehicle is ' + match.status + '. Do not admit without an authorised supervisor decision.');
      else setMessage('Vehicle is not in the register. Call reception to confirm the visit; an authorised supervisor must record a temporary approval.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Vehicle lookup failed.'); }
    finally { setBusy(false); }
  };

  const recordMovement = async (direction: 'entry' | 'exit') => {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await authedFetch(vehicleMovementUrl ?? ('/api/ops/vehicles/' + encodeURIComponent(site.id) + '/movements'), {
        method: 'POST',
        body: JSON.stringify({ movement: { plateNumber: plate, direction, driverName: driver, driverVerified: direction === 'entry' ? driverVerified : false, hostPerson: host || undefined, purpose: purpose || undefined } }),
      });
      const result = await response.json() as { authorised?: boolean; movement?: { decision?: string } };
      if (result.movement?.decision === 'temporary_approved') setMessage('Reception-approved temporary entry recorded.');
      else if (result.authorised) setMessage(direction === 'exit' ? 'Vehicle exit recorded.' : 'Vehicle entry recorded.');
      else setMessage('ENTRY DENIED. The vehicle, driver or approval could not be verified. Call the supervisor or reception.');
      setVehicleChecked(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to record vehicle movement.'); }
    finally { setBusy(false); }
  };

  const [visitorBusy, setVisitorBusy] = useState(false);

  const checkInVisitor = async (event: React.FormEvent) => {
    event.preventDefault();
    if (visitorBusy || !visitorName.trim() || !visitorCompany.trim() || !visitorHost.trim() || !receptionContactName.trim()) return;
    setVisitorBusy(true);
    setError(''); setMessage('');
    try {
      await onAddVisitor({
        siteId: site.id, visitorName: visitorName.trim(), company: visitorCompany.trim(),
        purpose: visitorPurpose, vehiclePlate: visitorPlate.trim() || undefined,
        badgeNumber: 'G-' + Math.floor(1000 + Math.random() * 9000),
        hostPerson: visitorHost.trim(), receptionContactName: receptionContactName.trim(), receptionConfirmedAt: new Date().toISOString(), notes: visitorNotes.trim() || undefined,
      });
      setMessage('Visitor check-in recorded.'); setVisitorName(''); setVisitorCompany('');
      setVisitorHost(''); setReceptionContactName(''); setVisitorPlate(''); setVisitorNotes(''); setVisitorPurpose('client_guest');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to confirm visitor check-in.');
    } finally {
      setVisitorBusy(false);
    }
  };

  const checkOutVisitor = async (visitorId: string) => {
    if (visitorBusy) return;
    setVisitorBusy(true);
    setError(''); setMessage('');
    try {
      await onCheckOutVisitor(visitorId);
      setMessage('Visitor check-out recorded.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to confirm visitor check-out.');
    } finally {
      setVisitorBusy(false);
    }
  };

  return <div className="space-y-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Entrance Gatehouse</h2><p className="text-sm text-slate-500 dark:text-slate-400">{site.name} · Tablet-friendly entrance operations</p></div>
      <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"><DoorOpen size={15}/> Gatehouse station</div>
    </div>
    {demoMode && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">Demo preview: vehicle database operations are read-only because no operational database is connected. Visitor entries remain local demo records.</div>}
    {(error || message) && <div role={error ? 'alert' : 'status'} className={'rounded-xl border p-3 text-sm '+(error?'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300':'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200')}>{error || message}</div>}
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-3"><div className="rounded-xl bg-blue-50 p-3 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"><CarFront size={23}/></div><div><h3 className="font-semibold text-lg">Vehicle entry / exit</h3><p className="text-xs text-slate-500">Quick number-plate lookup</p></div></div>
        <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">Vehicle registration number<input value={plate} onChange={e=>{setPlate(e.target.value.toUpperCase());setVehicleChecked(false);setVehicle(null);}} className={inputClass+' mt-1'} placeholder="Enter plate number"/></label>
        <button disabled={busy || demoMode || !plate.trim()} onClick={()=>void lookupVehicle()} className={actionClass+' w-full'}><Search size={17}/> Search vehicle register</button>
        {vehicleChecked && <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-1">
          {vehicle ? <><div className="flex items-center justify-between gap-2"><span className="font-mono text-lg font-bold">{vehicle.plateNumber}</span><span className={'rounded-full px-2 py-1 text-xs font-semibold '+(vehicle.status==='active'?'bg-emerald-100 text-emerald-700':'bg-rose-100 text-rose-700')}>{vehicle.status}</span></div><p className="text-sm">{vehicle.colour} {vehicle.make} {vehicle.model}</p><p className="text-xs text-slate-500">{vehicle.organisation || 'No company'} · Registered owner: {vehicle.registeredOwner}</p><p className="text-xs text-slate-500">Listed drivers: {vehicle.authorisedDrivers.join(', ') || 'No driver list recorded'}</p></> : <p className="text-sm font-medium text-amber-700 dark:text-amber-300">Unknown vehicle — reception confirmation required</p>}
        </div>}
        <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">Driver's full name<input value={driver} onChange={e=>setDriver(e.target.value)} className={inputClass+' mt-1'} placeholder="Confirm driver's name"/></label>
        <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">Host / person being visited<input value={host} onChange={e=>setHost(e.target.value)} className={inputClass+' mt-1'} placeholder="Host name"/></label>
        <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">Purpose<input value={purpose} onChange={e=>setPurpose(e.target.value)} className={inputClass+' mt-1'} placeholder="Reason for visit"/></label>
        <label className="flex items-start gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-sm"><input type="checkbox" checked={driverVerified} onChange={e=>setDriverVerified(e.target.checked)} className="mt-1"/><span>I checked the driver's identity. If the vehicle has an authorised driver list, the name matches.</span></label>
        <div className="grid grid-cols-2 gap-2"><button disabled={busy || demoMode || !vehicleChecked || !plate.trim() || !driver.trim() || !driverVerified} onClick={()=>void recordMovement('entry')} className={actionClass}><LogIn size={17}/> Record entry</button><button disabled={busy || demoMode || !plate.trim() || !driver.trim()} onClick={()=>void recordMovement('exit')} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-3 text-sm font-semibold"><LogOut size={17}/> Record exit</button></div>
        <div className="flex items-start gap-2 text-xs text-slate-500"><PhoneCall size={15} className="mt-0.5 shrink-0"/>Unknown or suspended vehicles must not enter automatically. Call reception, then have the supervisor record a temporary approval before retrying.</div>
      </section>
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"><UserRoundPlus size={23}/></div><div><h3 className="font-semibold text-lg">Visitor check-in</h3><p className="text-xs text-slate-500">Record visitors after reception confirms the visit</p></div></div>
        <form onSubmit={checkInVisitor} className="space-y-3">
          <label className="block text-sm text-slate-600 dark:text-slate-300">Visitor full name *<input required value={visitorName} onChange={e=>setVisitorName(e.target.value)} className={inputClass+' mt-1'}/></label>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Company / organisation *<input required value={visitorCompany} onChange={e=>setVisitorCompany(e.target.value)} className={inputClass+' mt-1'}/></label>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Person being visited *<input required value={visitorHost} onChange={e=>setVisitorHost(e.target.value)} className={inputClass+' mt-1'}/></label>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Receptionist who confirmed the visit *<input required value={receptionContactName} onChange={e=>setReceptionContactName(e.target.value)} className={inputClass+' mt-1'} placeholder="Name confirmed by phone"/></label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="block text-sm text-slate-600 dark:text-slate-300">Purpose<select value={visitorPurpose} onChange={e=>setVisitorPurpose(e.target.value as VisitorPurpose)} className={inputClass+' mt-1'}><option value="client_guest">Guest</option><option value="delivery">Delivery</option><option value="contractor">Contractor</option><option value="inspection">Inspection</option><option value="maintenance">Maintenance</option><option value="other">Other</option></select></label><label className="block text-sm text-slate-600 dark:text-slate-300">Vehicle plate<input value={visitorPlate} onChange={e=>setVisitorPlate(e.target.value.toUpperCase())} className={inputClass+' mt-1'}/></label></div>
          <label className="block text-sm text-slate-600 dark:text-slate-300">Notes<input value={visitorNotes} onChange={e=>setVisitorNotes(e.target.value)} className={inputClass+' mt-1'}/></label>
          <button disabled={visitorBusy} className={actionClass+' w-full'}><UserRoundPlus size={17}/> Check in visitor</button>
        </form>
        <div className="border-t border-slate-200 dark:border-slate-800 pt-3"><div className="mb-2 flex items-center justify-between"><h4 className="font-semibold text-sm">Currently on site</h4><span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-1 text-xs">{currentVisitors.length}</span></div>
          {currentVisitors.length===0?<p className="py-4 text-center text-xs text-slate-500">No visitors currently on site.</p>:<div className="max-h-64 space-y-2 overflow-auto">{currentVisitors.map(v=><div key={v.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{v.visitorName}</p><p className="truncate text-xs text-slate-500">{v.company} · {v.vehiclePlate || 'No vehicle'}</p><p className="text-[11px] text-slate-400">Since {new Date(v.checkedInAt).toLocaleTimeString()}</p></div><button disabled={visitorBusy} onClick={()=>void checkOutVisitor(v.id)} className="shrink-0 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold"><LogOut size={13} className="inline mr-1"/>Out</button></div>)}</div>}
        </div>
      </section>
    </div>
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 text-xs text-slate-500 flex items-center gap-2"><Users size={15}/> Gatehouse staff should verify the visitor with reception before checking them in. Visitor approval is currently recorded through the existing gatehouse workflow.</div>
  </div>;
}
