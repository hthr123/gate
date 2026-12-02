import { useCallback, useEffect, useMemo, useState } from 'react';
import { CarFront, CheckCircle2, LogIn, LogOut, Plus, Search, ShieldCheck, Ban } from 'lucide-react';
import type { SiteConfig } from '../types';

type VehicleStatus = 'active' | 'suspended' | 'expired';
interface RegisteredVehicle {
  id: number; plateNumber: string; make: string; model: string; colour: string;
  registeredOwner: string; organisation: string | null; authorisedDrivers: string[];
  photographUrl: string | null; status: VehicleStatus; validFrom: string | null; validUntil: string | null;
}
interface TemporaryAuthorisation { id: number; plateNumber: string; driverName: string; visitorName: string | null; hostPerson: string; purpose: string; receptionContactName: string; status: 'active' | 'revoked' | 'used' | 'expired'; validUntil: string; entriesAllowed: number; entriesUsed: number; }
interface Movement {
  id: number; plateNumber: string; direction: 'entry' | 'exit'; decision: 'registered' | 'temporary_approved' | 'denied' | 'exit_recorded';
  driverName: string; driverVerified: boolean; visitorName: string | null; hostPerson: string | null; purpose: string | null; occurredAt: string;
}
interface Props {
  site: SiteConfig;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  demoMode?: boolean;
  assignedSiteBase?: string;
}
const fieldClass = 'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50';
const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800';
async function encodeVehiclePhoto(file: File): Promise<string> {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose an image smaller than 20 MB.');
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the photo.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL('image/jpeg', 0.8);
    if (!encoded.startsWith('data:image/jpeg;base64,')) throw new Error('Could not encode the photo as JPEG.');
    return encoded.slice('data:image/jpeg;base64,'.length);
  } finally {
    image.close();
  }
}

export function VehiclesView({ site, authedFetch, demoMode = false, assignedSiteBase }: Props) {
  const vehicleBase = assignedSiteBase ? assignedSiteBase + '/vehicles' : '/api/ops/vehicles/' + encodeURIComponent(site.id);
  const movementPath = assignedSiteBase ? assignedSiteBase + '/vehicle-movements' : vehicleBase + '/movements';
  const temporaryPath = assignedSiteBase ? assignedSiteBase + '/temporary-vehicle-authorisations' : vehicleBase + '/temporary-authorisations';
  const [vehicles, setVehicles] = useState<RegisteredVehicle[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [authorisations, setAuthorisations] = useState<TemporaryAuthorisation[]>([]);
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
  const [photo, setPhoto] = useState<File | null>(null);
  const [viewPhotoId, setViewPhotoId] = useState<number | null>(null);
  const [viewPhoto, setViewPhoto] = useState<{ siteId: string; vehicleId: number; url: string } | null>(null);
  const [photoMessage, setPhotoMessage] = useState('');
  const [movementPlate, setMovementPlate] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverVerified, setDriverVerified] = useState(false);
  const [host, setHost] = useState('');
  const [purpose, setPurpose] = useState('');
  const [direction, setDirection] = useState<'entry' | 'exit'>('entry');
  const [showTemporaryApproval, setShowTemporaryApproval] = useState(false);
  const [tempPlate, setTempPlate] = useState('');
  const [tempDriver, setTempDriver] = useState('');
  const [tempVisitor, setTempVisitor] = useState('');
  const [tempHost, setTempHost] = useState('');
  const [tempPurpose, setTempPurpose] = useState('');
  const [receptionName, setReceptionName] = useState('');
  const [tempValidUntil, setTempValidUntil] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [vehicleRes, movementRes, authorisationRes] = await Promise.all([
        authedFetch(vehicleBase + '?search=' + encodeURIComponent(search) + (assignedSiteBase ? '&view=register' : '')),
        authedFetch(movementPath),
        authedFetch(temporaryPath),
      ]);
      if (!vehicleRes.ok || !movementRes.ok || !authorisationRes.ok) {
        throw new Error('Unable to load the vehicle register for this site.');
      }
      const vehicleData = await vehicleRes.json() as { vehicles?: RegisteredVehicle[] };
      const movementData = await movementRes.json() as { movements?: Movement[] };
      const authorisationData = await authorisationRes.json() as { authorisations?: TemporaryAuthorisation[] };
      setVehicles(vehicleData.vehicles ?? []);
      setMovements(movementData.movements ?? []);
      setAuthorisations(authorisationData.authorisations ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load vehicle records.');
    } finally { setLoading(false); }
  }, [assignedSiteBase, authedFetch, movementPath, temporaryPath, vehicleBase, search]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    setViewPhotoId(null);
    setPhoto(null);
  }, [site.id]);

  useEffect(() => {
    setViewPhoto(null);
    setPhotoMessage('');
    if (viewPhotoId === null || demoMode) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setPhotoMessage('Loading photo…');
    const path = vehicleBase + '/' + viewPhotoId + '/photo';
    void authedFetch(path, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error(response.status === 404 ? 'No private photo is stored for this vehicle.' : 'Unable to load the vehicle photo.');
      const image = await response.blob();
      if (controller.signal.aborted) return;
      if (image.type !== 'image/jpeg') throw new Error('Unexpected vehicle photo format.');
      objectUrl = URL.createObjectURL(image);
      setViewPhoto({ siteId: site.id, vehicleId: viewPhotoId, url: objectUrl });
      setPhotoMessage('');
    }).catch(error => {
      if (!controller.signal.aborted) setPhotoMessage(error instanceof Error ? error.message : 'Unable to load the vehicle photo.');
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [authedFetch, demoMode, site.id, vehicleBase, viewPhotoId]);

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
      const photographJpeg = photo ? await encodeVehiclePhoto(photo) : undefined;
      const response = await authedFetch(vehicleBase, {
        method: 'POST', body: JSON.stringify({ vehicle: {
          plateNumber: plate, make, model, colour, registeredOwner: owner,
          organisation: organisation || undefined,
          authorisedDrivers: drivers.split(',').map(v => v.trim()).filter(Boolean),
          validUntil: validUntil ? new Date(validUntil + 'T23:59:59').toISOString() : null,
          photographJpeg,
        } }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || 'Vehicle registration failed.');
      }
      setPlate(''); setMake(''); setModel(''); setColour(''); setOwner(''); setOrganisation('');
      setDrivers(''); setValidUntil(''); setPhoto(null); setShowRegistration(false);
      setNotice('Vehicle registered for this site.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Vehicle registration failed.'); }
    finally { setSaving(false); }
  };

  const recordMovement = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const response = await authedFetch(movementPath, {
        method: 'POST', body: JSON.stringify({ movement: { plateNumber: movementPlate, direction, driverName, driverVerified, hostPerson: host || undefined, purpose: purpose || undefined } }),
      });
      const result = await response.json() as { authorised?: boolean };
      setNotice(result.authorised ? 'Vehicle movement recorded. Registered vehicle is currently valid.' : 'Vehicle not authorised. Entry must not be granted; the attempt has been recorded.');
      if (result.authorised && (direction === 'entry' || direction === 'exit')) { setMovementPlate(''); setDriverName(''); setDriverVerified(false); setHost(''); setPurpose(''); }
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to record vehicle movement.'); }
    finally { setSaving(false); }
  };


  const createTemporaryApproval = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const response = await authedFetch(temporaryPath, {
        method: 'POST', body: JSON.stringify({ authorisation: {
          plateNumber: tempPlate, driverName: tempDriver, visitorName: tempVisitor || undefined,
          hostPerson: tempHost, purpose: tempPurpose, receptionContactName: receptionName,
          validUntil: new Date(tempValidUntil + 'T23:59:59').toISOString(), entriesAllowed: 1,
        } }),
      });
      if (!response.ok) throw new Error('Unable to record temporary approval.');
      setTempPlate(''); setTempDriver(''); setTempVisitor(''); setTempHost(''); setTempPurpose('');
      setReceptionName(''); setTempValidUntil(''); setShowTemporaryApproval(false);
      setNotice('Temporary approval recorded. The vehicle may enter once before expiry.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to record temporary approval.'); }
    finally { setSaving(false); }
  };

  const revokeTemporaryApproval = async (record: TemporaryAuthorisation) => {
    try {
      const response = await authedFetch(temporaryPath + '/' + record.id, { method: 'DELETE' });
      if (!response.ok) throw new Error('Unable to revoke approval.');
      setNotice('Temporary approval revoked.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to revoke approval.'); }
  };

  const changeStatus = async (vehicle: RegisteredVehicle, status: VehicleStatus) => {
    setError(''); setNotice('');
    try {
      const response = await authedFetch(vehicleBase + '/' + vehicle.id + '/status', {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error('Unable to update vehicle status.');
      setNotice(vehicle.plateNumber + ' updated to ' + status + '.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update vehicle.'); }
  };

  return <div className="space-y-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Vehicle Management</h2><p className="text-sm text-slate-500 dark:text-slate-400">Registered vehicles and gate movement records · {site.name}</p></div>
      <div className="flex flex-wrap gap-2"><button disabled={demoMode} title={demoMode ? 'Demo preview is read-only' : undefined} className={buttonClass} onClick={() => setShowRegistration(v => !v)}><Plus size={16}/> Register vehicle</button><button disabled={demoMode} className={secondaryClass} onClick={() => setShowTemporaryApproval(v => !v)}><CheckCircle2 size={15}/> Reception approval</button></div>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Vehicles in register</div><div className="mt-1 text-2xl font-semibold">{vehicles.length}</div></div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Active authorisations</div><div className="mt-1 text-2xl font-semibold text-emerald-600">{activeCount}</div></div>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Suspended records</div><div className="mt-1 text-2xl font-semibold text-rose-600">{suspendedCount}</div></div>
    </div>
    {demoMode && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">Demo preview is read-only. Vehicle records are not persisted here because no operational database is connected.</div>}
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</div>}
    {showTemporaryApproval && <form onSubmit={createTemporaryApproval} className="rounded-xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div><h3 className="font-semibold">Temporary visitor vehicle approval</h3><p className="text-xs text-slate-500">Use after calling reception and confirming the visit. This creates a one-entry approval for up to 48 hours.</p></div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-slate-500">Vehicle registration *<input required value={tempPlate} onChange={e=>setTempPlate(e.target.value.toUpperCase())} className={fieldClass}/></label>
        <label className="text-xs text-slate-500">Driver name *<input required value={tempDriver} onChange={e=>setTempDriver(e.target.value)} className={fieldClass}/></label>
        <label className="text-xs text-slate-500">Visitor name<input value={tempVisitor} onChange={e=>setTempVisitor(e.target.value)} className={fieldClass}/></label>
        <label className="text-xs text-slate-500">Host / person being visited *<input required value={tempHost} onChange={e=>setTempHost(e.target.value)} className={fieldClass}/></label>
        <label className="text-xs text-slate-500">Purpose of visit *<input required value={tempPurpose} onChange={e=>setTempPurpose(e.target.value)} className={fieldClass}/></label>
        <label className="text-xs text-slate-500">Receptionist who confirmed *<input required value={receptionName} onChange={e=>setReceptionName(e.target.value)} className={fieldClass} placeholder="Name confirmed on call"/></label>
        <label className="text-xs text-slate-500">Valid until *<input required type="date" value={tempValidUntil} onChange={e=>setTempValidUntil(e.target.value)} className={fieldClass}/></label>
      </div>
      <div className="flex flex-wrap gap-2"><button disabled={saving || demoMode} className={buttonClass}>Record phone approval</button><button type="button" className={secondaryClass} onClick={()=>setShowTemporaryApproval(false)}>Cancel</button></div>
    </form>}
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
        <label className="text-xs text-slate-500 sm:col-span-2 lg:col-span-3">
          Vehicle photo (optional)
          <input type="file" accept="image/*" capture="environment" className={fieldClass}
            onChange={event => setPhoto(event.target.files?.[0] ?? null)} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2"><button disabled={saving || demoMode} className={buttonClass}>Save vehicle</button><button type="button" className={secondaryClass} onClick={()=>setShowRegistration(false)}>Cancel</button></div>
    </form>}
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"><div className="border-b border-slate-200 dark:border-slate-800 p-3"><h3 className="font-semibold text-sm">Temporary reception approvals</h3><p className="text-xs text-slate-500">One-time entry permissions, recorded after a reception phone confirmation.</p></div><div className="divide-y divide-slate-100 dark:divide-slate-800">{authorisations.length===0?<p className="p-4 text-xs text-slate-500">No temporary approvals recorded.</p>:authorisations.slice(0,20).map(a=><div key={a.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex items-center gap-2"><span className="font-mono text-sm font-semibold">{a.plateNumber}</span><span className="text-[10px] rounded-full bg-amber-100 text-amber-800 px-2 py-0.5">{a.status}</span></div><p className="text-xs text-slate-600 dark:text-slate-300">{a.driverName} · {a.hostPerson} · Reception: {a.receptionContactName}</p><p className="text-[11px] text-slate-400">Expires {new Date(a.validUntil).toLocaleString()} · {a.entriesUsed}/{a.entriesAllowed} entries used</p></div>{a.status==='active' && <button disabled={demoMode} className={secondaryClass+' text-xs'} onClick={()=>void revokeTemporaryApproval(a)}>Revoke</button>}</div>)}</div></section>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,.8fr)]">
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 p-3"><h3 className="font-semibold text-sm">Authorised vehicle register</h3><div className="relative w-52 max-w-[55%]"><Search className="absolute left-2.5 top-2.5 text-slate-400" size={14}/><input value={search} onChange={e=>setSearch(e.target.value)} className={fieldClass+' pl-8 py-1.5 text-xs'} placeholder="Search plate or owner"/></div></div>
        {loading ? <p className="p-6 text-sm text-slate-500">Loading vehicle records…</p> : vehicles.length === 0 ? <div className="p-8 text-center text-sm text-slate-500"><CarFront className="mx-auto mb-2" size={28}/>{search ? 'No matching vehicles.' : 'No vehicles registered at this site yet.'}</div> : <div className="divide-y divide-slate-100 dark:divide-slate-800">{vehicles.map(v=><div key={v.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><div className="flex items-center gap-2"><span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{v.plateNumber}</span><span className={'rounded-full px-2 py-0.5 text-[10px] font-semibold '+(v.status==='active'?'bg-emerald-100 text-emerald-700':v.status==='suspended'?'bg-rose-100 text-rose-700':'bg-amber-100 text-amber-700')}>{v.status}</span></div><p className="text-sm text-slate-700 dark:text-slate-300">{v.colour} {v.make} {v.model} · {v.registeredOwner}</p><p className="text-xs text-slate-500">{v.organisation || 'No organisation'} · Drivers: {v.authorisedDrivers?.join(', ') || 'Not specified'}</p>
            {!demoMode && <button type="button" className="text-xs underline"
              onClick={() => setViewPhotoId(current => current === v.id ? null : v.id)}>
              {viewPhotoId === v.id ? 'Hide photo' : 'View photo'}
            </button>}
            {viewPhotoId === v.id && photoMessage && <p role="status" className="text-sm">{photoMessage}</p>}
            {viewPhotoId === v.id && viewPhoto?.siteId === site.id && viewPhoto.vehicleId === v.id &&
              <img src={viewPhoto.url} alt={'Vehicle ' + v.plateNumber} className="mt-2 max-h-64 rounded-lg" />}
          </div>
          <div className="flex shrink-0 gap-2">{v.status==='active'?<button disabled={demoMode} className={secondaryClass+' text-xs'} onClick={()=>void changeStatus(v,'suspended')}><Ban size={13}/> Suspend</button>:<button disabled={demoMode} className={secondaryClass+' text-xs'} onClick={()=>void changeStatus(v,'active')}><ShieldCheck size={13}/> Activate</button>}</div>
        </div>)}</div>}
      </section>
      <div className="space-y-4">
        <form onSubmit={recordMovement} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div><h3 className="font-semibold text-sm">Gate vehicle check</h3><p className="text-xs text-slate-500">Search the plate and record every entry or exit. An unknown vehicle is recorded as denied.</p></div>
          <div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>setDirection('entry')} className={direction==='entry'?buttonClass:secondaryClass}><LogIn size={15}/> Entry</button><button type="button" onClick={()=>setDirection('exit')} className={direction==='exit'?buttonClass:secondaryClass}><LogOut size={15}/> Exit</button></div>
          <label className="block text-xs text-slate-500">Vehicle registration *<input required value={movementPlate} onChange={e=>setMovementPlate(e.target.value.toUpperCase())} className={fieldClass} placeholder="Enter number plate"/></label>
          <label className="block text-xs text-slate-500">Driver name *<input required value={driverName} onChange={e=>setDriverName(e.target.value)} className={fieldClass} placeholder="Confirm driver identity"/></label>
          {direction === 'entry' && <label className="flex items-start gap-2 rounded-lg bg-slate-50 dark:bg-slate-800 p-3 text-xs text-slate-700 dark:text-slate-200"><input type="checkbox" checked={driverVerified} onChange={e=>setDriverVerified(e.target.checked)} className="mt-0.5"/><span>I have checked the driver's identity and confirmed they are permitted to enter. This verification is recorded.</span></label>}
          <label className="block text-xs text-slate-500">Host / person being visited<input value={host} onChange={e=>setHost(e.target.value)} className={fieldClass}/></label>
          <label className="block text-xs text-slate-500">Purpose<input value={purpose} onChange={e=>setPurpose(e.target.value)} className={fieldClass}/></label>
          <button disabled={saving || demoMode || (direction === 'entry' && !driverVerified)} className={buttonClass+' w-full'}><CheckCircle2 size={15}/> Record {direction}</button>
        </form>
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 p-3"><h3 className="font-semibold text-sm">Recent gate movements</h3><p className="text-xs text-slate-500">{onSiteCount} vehicles currently on site (based on loaded movement history)</p></div>
          <div className="max-h-[420px] overflow-auto divide-y divide-slate-100 dark:divide-slate-800">{movements.length===0?<p className="p-5 text-xs text-slate-500">No vehicle movements recorded.</p>:movements.slice(0,40).map(m=><div key={m.id} className="flex items-start justify-between gap-3 p-3"><div><div className="font-mono text-sm font-semibold">{m.plateNumber}</div><div className="text-xs text-slate-500">{m.driverName} · {m.direction} · {m.driverVerified ? 'ID checked' : 'Exit record'}</div><div className="text-[11px] text-slate-400">{new Date(m.occurredAt).toLocaleString()}</div></div><span className={'shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold '+(m.decision==='denied'?'bg-rose-100 text-rose-700':'bg-emerald-100 text-emerald-700')}>{m.decision==='denied'?'Denied':m.decision==='exit_recorded'?'Exit recorded':'Registered'}</span></div>)}</div>
        </section>
      </div>
    </div>
    <p className="text-xs text-slate-500">Operational note: a registered vehicle does not replace checking the driver or the reason for entry. Temporary reception approval, secure photo upload and camera/OCR support are not enabled yet.</p>
  </div>;
}
