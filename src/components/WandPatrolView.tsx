import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Checkpoint, Guard, SiteConfig } from '../types';

const prefix = 'watchpost_wand_demo_v1:';
const resetEvent = 'watchpost-wand-demo-reset';
const panel = 'space-y-3 rounded-xl border border-slate-500/30 p-4';
const input = 'block w-full rounded-lg border border-slate-500/50 bg-white p-2 dark:bg-slate-900';
const button = 'rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-40';

type OSMRead = { serial: string; data: string; serverTime: string; deviceTime?: string };

type Point = Pick<Checkpoint, 'id' | 'label' | 'zone'>;
type Stop = { point: Point; due: number };
type Assignment = { id: string; name: string; stops: Stop[]; start: number };
type Visit = { assignmentId?: string; at: number; guardId: string; point: Point; result: string; accepted: boolean };
type RecordState = {
  attendance: Record<string, { inAt: number; outAt?: number }>;
  plans: Record<string, Assignment>;
  visits: Visit[];
  additionalPoints: Point[];
};

function blank(): RecordState {
  return { attendance: {}, plans: {}, visits: [], additionalPoints: [] };
}

function read(siteId: string): RecordState {
  try {
    return { ...blank(), ...JSON.parse(localStorage.getItem(prefix + siteId) ?? '{}') };
  } catch {
    return blank();
  }
}

export function clearWandPatrolDemo() {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(prefix)) localStorage.removeItem(key);
  }
  window.dispatchEvent(new Event(resetEvent));
}

function localDateTime(at: number) {
  const date = new Date(at);
  return new Date(at - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function WandPatrolView({ site, guards, checkpoints, onManageAreas }: {
  site: SiteConfig;
  guards: Guard[];
  checkpoints: Checkpoint[];
  onManageAreas: () => void;
}) {
  const [osmReads, setOsmReads] = useState<OSMRead[]>([]);
  const [osmError, setOsmError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const result = await fetch('/api/ebs/reads', { cache: 'no-store', signal: controller.signal });
        if (!result.ok) throw new Error('OSM inbox unavailable');
        const reads = await result.json() as OSMRead[];
        if (!controller.signal.aborted) {
          setOsmReads(reads);
          setOsmError(false);
        }
      } catch {
        if (!controller.signal.aborted) setOsmError(true);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, []);
  const [data, setData] = useState(() => read(site.id));
  const [storageError, setStorageError] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [guardId, setGuardId] = useState('');
  const [route, setRoute] = useState('');
  const [start, setStart] = useState(() => localDateTime(Date.now()));
  const [area, setArea] = useState('');
  const [pointId, setPointId] = useState('');
  const [newPoint, setNewPoint] = useState('');
  const [due, setDue] = useState('');
  const [stops, setStops] = useState<Stop[]>([]);
  const [tapId, setTapId] = useState('');
  const [notice, setNotice] = useState('');
  const points = [...checkpoints, ...data.additionalPoints];
  const selectedPoint = points.find(point => point.id === pointId && point.zone === area);
  const selectedGuard = guards.find(guard => guard.id === guardId);
  const plan = data.plans[guardId];
  const session = data.attendance[guardId];
  const onDuty = session && !session.outAt;
  const startAt = Date.parse(start);
  const dueAt = Date.parse(due);
  const canAdd = selectedPoint && Number.isFinite(startAt) && dueAt > (stops.at(-1)?.due ?? startAt) && !stops.some(stop => stop.point.id === pointId);
  const canSave = selectedGuard && route.trim() && stops.length && Number.isFinite(startAt) && startAt < stops[0]?.due;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    const reset = () => { setData(blank()); setGuardId(''); setTapId(''); setNotice(''); };
    window.addEventListener(resetEvent, reset);
    return () => { window.clearInterval(timer); window.removeEventListener(resetEvent, reset); };
  }, []);

  const save = (next: RecordState) => {
    setData(next);
    try {
      localStorage.setItem(prefix + site.id, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  };

  const selectGuard = (id: string) => {
    const assignment = data.plans[id];
    setGuardId(id);
    setRoute(assignment?.name ?? '');
    setStart(localDateTime(assignment?.start ?? Date.now()));
    setStops(assignment?.stops ?? []);
    setTapId('');
    setDue('');
    setNotice('');
  };

  const toggleAttendance = () => {
    if (!selectedGuard) return;
    const at = Date.now();
    const updated = onDuty ? { ...session, outAt: at } : { inAt: at };
    save({ ...data, attendance: { ...data.attendance, [guardId]: updated } });
    setNotice(onDuty ? 'Sample clock-out recorded.' : 'Sample clock-in recorded.');
  };

  const saveAssignment = (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    save({ ...data, plans: { ...data.plans, [guardId]: { id: crypto.randomUUID(), name: route.trim(), stops, start: startAt } } });
    setNotice('Route assigned to ' + selectedGuard.name + '.');
  };

  const addCheckpoint = () => {
    const label = newPoint.trim();
    if (!site.zoneOptions.includes(area) || !label || points.some(point => point.zone === area && point.label.toLowerCase() === label.toLowerCase())) return;
    const point = { id: crypto.randomUUID(), label, zone: area };
    save({ ...data, additionalPoints: [...data.additionalPoints, point] });
    setPointId(point.id);
    setNewPoint('');
  };

  const formatTime = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const visitFor = (id: string, assignment: Assignment, stop: Stop) => data.visits.find(visit =>
    visit.guardId === id && visit.assignmentId === assignment.id && visit.point.id === stop.point.id && visit.accepted && visit.at >= assignment.start,
  );

  const sampleTap = () => {
    const point = points.find(item => item.id === tapId);
    if (!point || !onDuty || !selectedGuard) return;
    const at = Date.now();
    const stop = plan?.stops.find(item => item.point.id === point.id);
    const next = plan?.stops.find(item => !visitFor(guardId, plan, item));
    const result = !plan || !stop ? 'Outside assigned route'
      : at < plan.start ? 'Before route starts'
      : visitFor(guardId, plan, stop) ? 'Duplicate'
      : next !== stop ? 'Out of order'
      : at > stop.due ? 'Visited late' : 'Visited on time';
    const accepted = result === 'Visited late' || result === 'Visited on time';
    save({ ...data, visits: [{ assignmentId: plan?.id, at, guardId, point, result, accepted }, ...data.visits] });
    setNow(at);
    setNotice(result + ' · ' + point.label);
  };

  return <div className="space-y-5">
    <header className="flex flex-wrap justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">Wand patrol control room</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Sample events · {site.name}</p>
        <p className="text-sm">A tap records a checkpoint visit at a specific time. Position between checkpoints is unknown.</p>
      </div>
      <button type="button" className="self-start rounded-lg border px-3 py-2" onClick={onManageAreas}>Manage patrol areas</button>
    </header>
    {storageError && <p role="alert">Local storage is unavailable. Changes may be lost when Watchpost closes.</p>}
    <section className={panel}>
      <h2 className="font-semibold">Guard attendance and patrol progress</h2>
      {guards.length === 0 && <p>No guards are assigned to this site.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {guards.map(guard => {
          const attendance = data.attendance[guard.id];
          const assignment = data.plans[guard.id];
          const last = data.visits.find(visit => visit.guardId === guard.id);
          return <article key={guard.id} className={panel}>
            <div className="flex flex-wrap justify-between gap-2">
              <h3 className="font-semibold">{guard.name} · {guard.callsign}</h3>
              <button type="button" className="text-sm underline" onClick={() => selectGuard(guard.id)}>Manage {guard.callsign}</button>
            </div>
            <p className="text-sm">{attendance?.outAt ? 'Clocked out · ' + formatTime(attendance.outAt)
              : attendance ? 'Clocked in · ' + formatTime(attendance.inAt) : 'Awaiting clock-in'}</p>
            <p className="text-sm">{last ? 'Latest tap · ' + last.point.label + ' · ' + formatTime(last.at) + ' · ' + last.result : 'No taps recorded'}</p>
            {assignment ? <>
              <p className="text-sm font-semibold">{assignment.name} · starts {formatTime(assignment.start)}</p>
              <ol className="list-decimal space-y-1 pl-4 text-sm">
                {assignment.stops.map(stop => {
                  const visit = visitFor(guard.id, assignment, stop);
                  return <li key={stop.point.id}>{stop.point.label} · Due {formatTime(stop.due)} · {visit ? visit.result + ' at ' + formatTime(visit.at) : now > stop.due ? 'Overdue' : 'Pending'}</li>;
                })}
              </ol>
            </> : <p className="text-sm">No route assigned</p>}
          </article>;
        })}
      </div>
    </section>
    <section className={panel}>
      <h2 className="font-semibold">Assign a patrol</h2>
      <p className="text-sm">Times use this PC’s time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</p>
      <label className="block text-sm">Guard<select className={input} value={guardId} onChange={event => selectGuard(event.target.value)}>
        <option value="">Choose a guard</option>
        {guards.map(guard => <option key={guard.id} value={guard.id}>{guard.name} · {guard.callsign}</option>)}
      </select></label>
      {selectedGuard && <>
        <button type="button" className={button} onClick={toggleAttendance}>{onDuty ? 'Record sample clock-out' : 'Record sample clock-in'}</button>
        <form className="space-y-3" onSubmit={saveAssignment}>
          {site.patrolRoutes.length > 0 && <label className="block text-sm">Use an existing route name
            <select className={input} value={site.patrolRoutes.some(item => item.name === route) ? route : ''} onChange={event => setRoute(event.target.value)}>
              <option value="">Choose a route or enter a new name</option>
              {site.patrolRoutes.map(item => <option key={item.id}>{item.name}</option>)}
            </select>
          </label>}
          <div className="grid gap-2 md:grid-cols-2">
            <label className="text-sm">Route name<input className={input} value={route} onChange={event => setRoute(event.target.value)} maxLength={80} required /></label>
            <label className="text-sm">Patrol starts<input className={input} type="datetime-local" value={start} onChange={event => setStart(event.target.value)} required /></label>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <label className="text-sm">Patrol area<select className={input} value={area} onChange={event => { setArea(event.target.value); setPointId(''); }}>
              <option value="">Choose an area</option>{site.zoneOptions.map(zone => <option key={zone}>{zone}</option>)}
            </select></label>
            <label className="text-sm">Checkpoint<select className={input} value={pointId} onChange={event => setPointId(event.target.value)}>
              <option value="">Choose a checkpoint</option>{points.filter(point => point.zone === area).map(point => <option key={point.id} value={point.id}>{point.label}</option>)}
            </select></label>
            <label className="text-sm">Checkpoint name to add<input className={input} value={newPoint} onChange={event => setNewPoint(event.target.value)} maxLength={80} /></label>
            <button type="button" className={button + ' self-end'} disabled={!area || !newPoint.trim() || points.some(point => point.zone === area && point.label.toLowerCase() === newPoint.trim().toLowerCase())} onClick={addCheckpoint}>Add checkpoint to area</button>
            <label className="text-sm">Checkpoint due by<input className={input} type="datetime-local" value={due} onChange={event => setDue(event.target.value)} /></label>
            <button type="button" className={button + ' self-end'} disabled={!canAdd} onClick={() => {
              if (!canAdd) return;
              setStops([...stops, { point: selectedPoint, due: dueAt }]);
              setPointId('');
              setDue('');
            }}>Add stop to route</button>
          </div>
          <p className="text-sm">Add stops in patrol order with increasing deadlines. For an overnight patrol, use the next date after midnight.</p>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {stops.map(stop => <li key={stop.point.id}>{stop.point.label} · Due {formatTime(stop.due)} <button type="button" className="underline" aria-label={'Remove ' + stop.point.label} onClick={() => setStops(stops.filter(item => item !== stop))}>Remove</button></li>)}
          </ol>
          <button className={button} disabled={!canSave}>Assign route</button>
        </form>
        <div className="space-y-2 border-t border-slate-500/30 pt-3">
          <label className="block text-sm">Sample tap checkpoint<select className={input} value={tapId} onChange={event => setTapId(event.target.value)}>
            <option value="">Choose a checkpoint</option>{points.map(point => <option key={point.id} value={point.id}>{point.label} · {point.zone}</option>)}
          </select></label>
          <button type="button" className={button} disabled={!onDuty || !tapId} onClick={sampleTap}>Record sample wand tap</button>
        </div>
      </>}
      <p role="status" className="text-sm">{notice}</p>
    </section>
    <section className={panel}>
      <h2 className="font-semibold">Sample checkpoint tap history</h2>
      {data.visits.length ? <ol className="space-y-1 text-sm">{data.visits.slice(0, 50).map((visit, index) => <li key={visit.at + ':' + index}>{formatTime(visit.at)} · {guards.find(guard => guard.id === visit.guardId)?.name ?? visit.guardId} · {visit.point.label} · {visit.result}</li>)}</ol> : <p className="text-sm">No taps have been recorded at this site.</p>}
    </section>
    <section className={panel}>
      <h2 className="font-semibold">EBS wand inbox</h2>
      <p className="text-sm">Raw reads from OSM.Server across all devices. Guard and checkpoint assignments require device validation.</p>
      {osmError && <p role="alert">Cannot load the local receiver inbox. Check the Watchpost console.</p>}
      {osmReads.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr><th scope="col">Wand serial</th><th scope="col">Tag ID</th><th scope="col">OSM receipt (UTC)</th><th scope="col">Device timestamp</th></tr></thead>
        <tbody>{osmReads.map((read, index) => <tr key={index}><td>{read.serial}</td><td>{read.data}</td><td>{read.serverTime}</td><td>{read.deviceTime || 'Unavailable'}</td></tr>)}</tbody>
      </table></div> : <p className="text-sm">No RFID reads received.</p>}
    </section>
  </div>;
}
