import { useCallback, useEffect, useMemo, useState } from 'react';
import { CarFront, CheckCircle2, Clock3, LogIn, LogOut, Plus, Search, ShieldAlert, ShieldCheck, Ban } from 'lucide-react';
import type { SiteConfig } from '../types';

type VehicleStatus = 'active' | 'suspended' | 'expired';
interface RegisteredVehicle {
  id: number; plateNumber: string; make: string; model: string; colour: string;
  registeredOwner: string; organisation: string | null; authorisedDrivers: string[];
  photographUrl: string | null; status: VehicleStatus; validFrom: string | null; validUntil: string | null;
}
interface Movement {
  id: number; plateNumber: string; direction: 'entry' | 'exit'; decision: 'registered' | 'temporary_approved' | 'denied' | 'exit_recorded';
  driverName: string; visitorName: string | null; hostPerson: string | null; purpose: string | null; occurredAt: string;
}
interface Props {
  site: SiteConfig;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  demoMode?: boolean;
}
const fieldClass = 'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50';
const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800';
export function VehiclesView({ site, authedFetch, demoMode = false }: Props) {
  const [vehicles, setVehicles] = useState<RegisteredVehicle[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showRegistration, setShowRegistration] = useState(false);
  const [plate, setPlate] = useState('');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [colour, setColour] = useState('');
  const [owner, setOwner] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [drivers, setDrivers] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [movementPlate, setMovementPlate] = useState('');
  const [driverName, setDriverName] = useState('');
  const [host, setHost] = useState('');
  const [purpose, setPurpose] = useState('');
  const [direction, setDirection] = useState<'entry' | 'exit'>('entry');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [vehicleRes, movementRes] = await Promise.all([
        authedFetch('/api/ops/vehicles/' + encodeURIComponent(site.id) + '?search=' + encodeURIComponent(search)),
        authedFetch('/api/ops/vehicles/' + encodeURIComponent(site.id) + '/movements'),
      ]);
      const vehicleData = await vehicleRes.json() as { vehicles?: RegisteredVehicle[] };
      const movementData = await movementRes.json() as { movements?: Movement[] };
      setVehicles(vehicleData.vehicles ?? []);
      setMovements(movementData.movements ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load vehicle records.');
    } finally { setLoading(false); }
  }, [authedFetch, site.id, search]);

  useEffect(() => { void load(); }, [load]);

  const activeCount = vehicles.filter(v => v.status === 'active').length;
  const suspendedCount = vehicles.filter(v => v.status === 'suspended').length;
  const onSiteCount = useMemo(() => {
    const state = new Map<string, boolean>();
    for (const m of [...movements].reverse()) state.set(m.plateNumber.replace(/[\\s-]+/g, '').toUpperCase(), m.direction === 'entry' && m.decision !== 'denied');
    return [...state.values()].filter(Boolean).length;
  }, [movements]);

  const register = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      await authedFetch('/api/ops/vehicles/' + encodeURIComponent(site.id), {
        method: 'POST', body: JSON.stringify({ vehicle: {
          plateNumber: plate, make, model, colour, registeredOwner: owner,
          organisation: organisation || undefined,
          authorisedDrivers: drivers.split(',').map(v => v.trim()).filter(Boolean),
          validUntil: validUntil ? new Date(validUntil + 'T23:59:59').toISOString() : null,
          photographUrl: photoUrl || undefined,
        } }),
      });
      setPlate(''); setMake(''); setModel(''); setColour(''); setOwner(''); setOrganisation('');
      setDrivers(''); setValidUntil(''); setPhotoUrl(''); setShowRegistration(false);
      setNotice('Vehicle registered for this site.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Vehicle registration failed.'); }
    finally { setSaving(false); }
  };

  const recordMovement = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const response = await authedFetch('/api/ops/vehicles/' + encodeURIComponent(site.id) + '/movements', {
        method: 'POST', body: JSON.stringify({ movement: { plateNumber: movementPlate, direction, driverName, hostPerson: host || undefined, purpose: purpose || undefined } }),
      });
      const result = await response.json() as { authorised?: boolean };
      setNotice(result.authorised ? 'Vehicle movement recorded. Registered vehicle is currently valid.' : 'Vehicle not authorised. Entry must not be granted; the attempt has been recorded.');
      if (result.authorised && (direction === 'entry' || direction === 'exit')) { setMovementPlate(''); setDriverName(''); setHost(''); setPurpose(''); }
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to record vehicle movement.'); }
    finally { setSaving(false); }
  };

  const changeStatus = async (vehicle: RegisteredVehicle, status: VehicleStatus) => {
    setError(''); setNotice('');
    try {
      await authedFetch('/api/ops/vehicles/' + encodeURIComponent(site.id) + '/' + vehicle.id + '/status', {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      setNotice(vehicle.plateNumber + ' updated to ' + status + '.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update vehicle.'); }
  };

  return <div className="space-y-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Vehicle Management</h2><p className="text-sm text-slate-500 dark:text-slate-400">Registered vehicles and gate movement records · {site.name}</p></div>
      <button disabled={demoMode} title={demoMode ? 'Demo preview is read-only' : undefined} className={buttonClass} onClick={() => setShowRegistration(v => !v)}><Plus size={16}/> Register vehicle</button>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Vehicles in register</div><div className="mt-1 text-2xl font-semibold">{vehicles.length}</div></div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Active authorisations</div><div className="mt-1 text-2xl font-semibold text-emerald-600">{activeCount}</div></div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Suspended records</div><div className="mt-1 text-2xl font-semibold text-rose-600">{suspendedCount}</div></div>
    </div>
    {demoMode && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">Demo preview is read-only. Vehicle records are not persisted here because no operational database is connected.</div>}\n    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</div>}
    {showRegistration && <form onSubmit={register} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div><h3 className="font-semibold">Register a vehicle</h3><p className="text-xs text-slate-500">Complete this during a quieter administrative period. Registration applies to this site only.</p></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-slate-500">Registration number *<input required value={plate} onChange={e=>setPlate(e.target.value.toUpperCase())} className={fieldClass} placeholder="ABC 1234"/></label>
        <label className="text-xs text-slate-500">Make *<input required value={make} onChange={e=>setMake(e.target.value)} className={fieldClass} placeholder="Toyota"/></label>
        <label className="text-xs text-slate-500">Model *<input required value={model} onChange={e=>setModel(e.target.value)} className={fieldClass} placeholder="Hilux"/></label>
        <label className="text-xs text-slate-500">Colour *<input required value={colour} onChange={e=>setColour(e.target.value)} className={fieldClass} placeholder="White"/></label>
        <label className="text-xs text-slate-500">Registered owner *<input required value={owner} onChange={e=>setOwner(e.target.value)} className={fieldClass} placeholder="Owner name"/></label>
        <label className="text-xs text-slate-500">Company / department<input value={organisation} onChange={e=>setOrganisation(e.target.value)} className={fieldClass} placeholder="Company name"/></label>
        <label className="text-xs text-slate-500 sm:col-span-2">Authorised drivers (comma-separated)<input value={drivers} onChange={e=>setDrivers(e.target.value)} className={fieldClass} placeholder="Driver names"/></label>
        <label className="text-xs text-slate-500">Valid until<input type="date" value={validUntil} onChange={e=>setValidUntil(e.target.value)} className={fieldClass}/></label>
        <label className="text-xs text-slate-500 sm:col-span-2 lg:col-span-3">Vehicle photograph HTTPS URL (optional)<input type="url" value={photoUrl} onChange={e=>setPhotoUrl(e.target.value)} className={fieldClass} placeholder="https://..."/><span className="mt-1 block text-[11px]">Direct camera upload will be added with secure storage; do not use a public link for sensitive images.</span></label>
      </div>
      <div className="flex flex-wrap gap-2"><button disabled={saving || demoMode} className={buttonClass}>Save vehicle</button><button type="button" className={secondaryClass} onClick={()=>setShowRegistration(false)}>Cancel</button></div>
    </form>}
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,.8fr)]">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 p-3"><h3 className="font-semibold text-sm">Authorised vehicle register</h3><div className="relative w-52 max-w-[55%]"><Search className="absolute left-2.5 top-2.5 text-slate-400" size={14}/><input value={search} onChange={e=>setSearch(e.target.value)} className={fieldClass+' pl-8 py-1.5 text-xs'} placeholder="Search plate or owner"/></div></div>
        {loading ? <p className="p-6 text-sm text-slate-500">Loading vehicle records…</p> : vehicles.length === 0 ? <div className="p-8 text-center text-sm text-slate-500"><CarFront className="mx-auto mb-2" size={28}/>{search ? 'No matching vehicles.' : 'No vehicles registered at this site yet.'}</div> : <div className="divide-y divide-slate-100 dark:divide-slate-800">{vehicles.map(v=><div key={v.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><div className="flex items-center gap-2"><span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{v.plateNumber}</span><span className={'rounded-full px-2 py-0.5 text-[10px] font-semibold '+(v.status==='active'?'bg-emerald-100 text-emerald-700':v.status==='suspended'?'bg-rose-100 text-rose-700':'bg-amber-100 text-amber-700')}>{v.status}</span></div><p className="text-sm text-slate-700 dark:text-slate-300">{v.colour} {v.make} {v.model} · {v.registeredOwner}</p><p className="text-xs text-slate-500">{v.organisation || 'No organisation'} · Drivers: {v.authorisedDrivers?.join(', ') || 'Not specified'}</p></div>
          <div className="flex shrink-0 gap-2">{v.status==='active'?<button disabled={demoMode} className={secondaryClass+' text-xs'} onClick={()=>void changeStatus(v,'suspended')}><Ban size={13}/> Suspend</button>:<button disabled={demoMode} className={secondaryClass+' text-xs'} onClick={()=>void changeStatus(v,'active')}><ShieldCheck size={13}/> Activate</button>}</div>
        </div>)}</div>}
      </section>
      <div className="space-y-4">
        <form onSubmit={recordMovement} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div><h3 className="font-semibold text-sm">Gate vehicle check</h3><p className="text-xs text-slate-500">Search the plate and record every entry or exit. An unknown vehicle is recorded as denied.</p></div>
          <div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>setDirection('entry')} className={direction==='entry'?buttonClass:secondaryClass}><LogIn size={15}/> Entry</button><button type="button" onClick={()=>setDirection('exit')} className={direction==='exit'?buttonClass:secondaryClass}><LogOut size={15}/> Exit</button></div>
          <label className="block text-xs text-slate-500">Vehicle registration *<input required value={movementPlate} onChange={e=>setMovementPlate(e.target.value.toUpperCase())} className={fieldClass} placeholder="Enter number plate"/></label>
          <label className="block text-xs text-slate-500">Driver name *<input required value={driverName} onChange={e=>setDriverName(e.target.value)} className={fieldClass} placeholder="Confirm driver identity"/></label>
          <label className="block text-xs text-slate-500">Host / person being visited<input value={host} onChange={e=>setHost(e.target.value)} className={fieldClass}/></label>
          <label className="block text-xs text-slate-500">Purpose<input value={purpose} onChange={e=>setPurpose(e.target.value)} className={fieldClass}/></label>
          <button disabled={saving || demoMode} className={buttonClass+' w-full'}><CheckCircle2 size={15}/> Record {direction}</button>
        </form>
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 p-3"><h3 className="font-semibold text-sm">Recent gate movements</h3><p className="text-xs text-slate-500">{onSiteCount} vehicles currently on site (based on loaded movement history)</p></div>
          <div className="max-h-[420px] overflow-auto divide-y divide-slate-100 dark:divide-slate-800">{movements.length===0?<p className="p-5 text-xs text-slate-500">No vehicle movements recorded.</p>:movements.slice(0,40).map(m=><div key={m.id} className="flex items-start justify-between gap-3 p-3"><div><div className="font-mono text-sm font-semibold">{m.plateNumber}</div><div className="text-xs text-slate-500">{m.driverName} · {m.direction}</div><div className="text-[11px] text-slate-400">{new Date(m.occurredAt).toLocaleString()}</div></div><span className={'shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold '+(m.decision==='denied'?'bg-rose-100 text-rose-700':'bg-emerald-100 text-emerald-700')}>{m.decision==='denied'?'Denied':m.decision==='exit_recorded'?'Exit recorded':'Registered'}</span></div>)}</div>
        </section>
      </div>
    </div>
    <p className="text-xs text-slate-500">Operational note: a registered vehicle does not replace checking the driver or the reason for entry. Temporary reception approval, secure photo upload and camera/OCR support are not enabled yet.</p>
  </div>;
}
