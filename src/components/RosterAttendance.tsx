import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ShiftAssignment } from '../types';

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
type MyShift = Pick<ShiftAssignment, 'id' | 'post' | 'status' | 'startsAt' | 'endsAt' | 'clockedInAt'>;
type AssignedGuard = { uid: string; name: string | null };

async function readResponse(response: Response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Roster request failed.');
  return data;
}

export function GuardAttendance({ base, fetch }: { base: string; fetch: Fetch }) {
  const [shifts, setShifts] = useState<MyShift[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const reload = useCallback(async () => {
    try {
      const data = await readResponse(await fetch(base + '/my-roster'));
      setShifts(data.shifts);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load your roster.');
    }
  }, [base, fetch]);

  useEffect(() => { void reload(); }, [reload]);

  const record = async (shift: MyShift, action: 'in' | 'out') => {
    setSaving(true);
    setMessage('');
    try {
      const data = await readResponse(await fetch(base + '/roster/' + encodeURIComponent(shift.id) + '/attendance', {
        method: 'POST', body: JSON.stringify({ action }),
      }));
      setMessage('Clock-' + action + ' recorded at ' + new Date(data.recordedAt).toLocaleTimeString() + '.');
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Attendance could not be confirmed. Try again when connected.');
    } finally {
      setSaving(false);
    }
  };

  return <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <div className="flex justify-between gap-3"><h2 className="font-semibold">My roster</h2>
      <button type="button" className="text-sm underline" onClick={() => void reload()}>Refresh</button></div>
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    {shifts?.length === 0 && <p className="mt-2 text-sm">No upcoming shifts linked to your account.</p>}
    {shifts?.map(shift => <div key={shift.id} className="mt-3 flex items-center justify-between gap-3 border-t pt-3 text-sm">
      <div><strong>{shift.post}</strong><p>{shift.startsAt && new Date(shift.startsAt).toLocaleString()} · {shift.status}</p></div>
      {shift.status === 'SCHEDULED' && <button type="button" className="rounded-lg border px-3 py-2" disabled={saving}
        onClick={() => void record(shift, 'in')}>Clock in</button>}
      {shift.status === 'ACTIVE' && shift.clockedInAt && <button type="button" className="rounded-lg border px-3 py-2" disabled={saving}
        onClick={() => void record(shift, 'out')}>Clock out</button>}
    </div>)}
  </section>;
}

export function SupervisorRosterLink({ base, fetch, shifts, onSaved }: {
  base: string; fetch: Fetch; shifts: ShiftAssignment[]; onSaved: () => Promise<void>;
}) {
  const [guards, setGuards] = useState<AssignedGuard[] | null>(null);
  const [shiftId, setShiftId] = useState('');
  const [guardUid, setGuardUid] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const eligible = shifts.filter(shift => shift.status === 'SCHEDULED' && shift.startsAt && shift.endsAt);
  if (!eligible.length) return null;

  const loadGuards = async () => {
    try {
      const data = await readResponse(await fetch(base + '/guard-cards'));
      setGuards(data.guards);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load assigned guards.');
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      await readResponse(await fetch(base + '/roster/' + encodeURIComponent(shiftId) + '/guard', {
        method: 'PUT', body: JSON.stringify({ guardUid }),
      }));
      setMessage('Shift linked. The guard can sign in and record attendance.');
      await onSaved().catch(() => {});
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to link this shift.');
    } finally {
      setSaving(false);
    }
  };

  return <div className="mt-4 rounded-lg border p-3 text-sm">
    <h3 className="font-semibold">Link a guard account to a shift</h3>
    {!guards ? <button type="button" onClick={() => void loadGuards()} className="mt-2 underline">Load assigned guards</button> :
      <form onSubmit={save} className="mt-2 flex flex-wrap items-end gap-2">
        <label className="grid gap-1">Roster shift
          <select required value={shiftId} onChange={event => setShiftId(event.target.value)} className="rounded border bg-transparent p-2">
            <option value="">Select shift</option>
            {eligible.map(shift => <option key={shift.id} value={shift.id}>
              {shift.guardName} · {shift.post} · {new Date(shift.startsAt!).toLocaleString()}{shift.assignmentId ? ' · linked' : ''}
            </option>)}
          </select>
        </label>
        <label className="grid gap-1">Guard account
          <select required value={guardUid} onChange={event => setGuardUid(event.target.value)} className="rounded border bg-transparent p-2">
            <option value="">Select guard</option>
            {guards.map(guard => <option key={guard.uid} value={guard.uid}>{guard.name || guard.uid}</option>)}
          </select>
        </label>
        <button type="submit" disabled={saving} className="rounded border px-3 py-2">Link account</button>
      </form>}
    {message && <p role="status" className="mt-2">{message}</p>}
  </div>;
}
