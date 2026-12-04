import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { auth } from '../lib/firebase';
import type { ShiftAssignment } from '../types';

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
type MyShift = Pick<ShiftAssignment, 'id' | 'post' | 'status' | 'startsAt' | 'endsAt' | 'clockedInAt'>;
type AssignedGuard = { uid: string; name: string | null };

async function readResponse(response: Response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Roster request failed.');
  return data;
}

type AttendanceAction = {
  shiftId: string;
  post: string;
  action: 'in' | 'out';
  occurredAt: string;
  rejected?: string;
};

export function GuardAttendance({ actorUid, base, fetch }: { actorUid: string; base: string; fetch: Fetch }) {
  const [shifts, setShifts] = useState<MyShift[] | null>(null);
  const [queue, setQueue] = useState<AttendanceAction[]>([]);
  const [message, setMessage] = useState('');
  const syncing = useRef(false);
  const refreshSequence = useRef(0);
  const mounted = useRef(false);
  const queueKey = 'watchpost.attendance.v1:' + JSON.stringify([actorUid, base]);

  const readQueue = useCallback((): AttendanceAction[] => {
    const records = JSON.parse(localStorage.getItem(queueKey) || '[]');
    if (!Array.isArray(records) || records.some(item => !item || typeof item.shiftId !== 'string' ||
        !['in', 'out'].includes(item.action) || typeof item.occurredAt !== 'string')) {
      throw new Error('Local attendance queue is invalid.');
    }
    return records;
  }, [queueKey]);

  const saveQueue = useCallback((records: AttendanceAction[]) => {
    localStorage.setItem(queueKey, JSON.stringify(records));
    if (mounted.current) setQueue(records);
  }, [queueKey]);

  const reload = useCallback(async () => {
    if (!navigator.onLine || auth.currentUser?.uid !== actorUid) return;
    const sequence = ++refreshSequence.current;
    try {
      const data = await readResponse(await fetch(base + '/my-roster'));
      if (mounted.current && sequence === refreshSequence.current) setShifts(data.shifts);
    } catch (error) {
      if (mounted.current) setMessage(error instanceof Error ? error.message : 'Unable to load your roster.');
    }
  }, [actorUid, base, fetch]);

  const flush = useCallback(async () => {
    if (syncing.current || !navigator.onLine || auth.currentUser?.uid !== actorUid) return;
    syncing.current = true;
    let recorded = false;
    try {
      for (const event of readQueue()) {
        if (!mounted.current || auth.currentUser?.uid !== actorUid) return;
        if (event.rejected) continue;
        const response = await fetch(base + '/roster/' + encodeURIComponent(event.shiftId) + '/attendance', {
          method: 'POST', body: JSON.stringify({ action: event.action, occurredAt: event.occurredAt }),
        });
        const rejected = [400, 403, 409].includes(response.status);
        if (!response.ok && !rejected) throw new Error('Attendance is still queued. Upload will retry.');
        if (response.ok) await readResponse(response);
        const remaining = readQueue().filter(item =>
          item.shiftId !== event.shiftId || item.action !== event.action || item.occurredAt !== event.occurredAt);
        if (rejected) {
          const data = await response.json().catch(() => ({}));
          remaining.push({ ...event, rejected: data.error || 'Attendance was rejected.' });
        } else {
          recorded = true;
        }
        saveQueue(remaining);
      }
      if (recorded && mounted.current) {
        setMessage('Attendance confirmed by the server.');
      }
    } catch (error) {
      if (mounted.current) setMessage(error instanceof Error ? error.message : 'Attendance is still queued.');
    } finally {
      syncing.current = false;
      if (recorded && mounted.current) void reload();
    }
  }, [actorUid, base, fetch, readQueue, reload, saveQueue]);

  useEffect(() => {
    mounted.current = true;
    try { setQueue(readQueue()); }
    catch { setMessage('Local attendance storage is unavailable.'); }
    const retry = () => { void flush(); };
    void reload();
    retry();
    const reconnect = () => { void reload(); retry(); };
    window.addEventListener('online', reconnect);
    const timer = window.setInterval(retry, 30_000);
    return () => {
      mounted.current = false;
      refreshSequence.current += 1;
      window.removeEventListener('online', reconnect);
      window.clearInterval(timer);
    };
  }, [flush, readQueue, reload]);

  const record = (shift: MyShift, action: 'in' | 'out') => {
    if (auth.currentUser?.uid !== actorUid) return;
    try {
      const records = readQueue();
      if (records.some(item => item.shiftId === shift.id && item.action === action)) return;
      if (records.length >= 100) throw new Error('Attendance queue is full. Sync or clear reviewed rejections first.');
      saveQueue([...records, { shiftId: shift.id, post: shift.post, action, occurredAt: new Date().toISOString() }]);
      setMessage('Saved on this device. Awaiting server confirmation.');
      void flush();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Attendance could not be saved.');
    }
  };

  const dismissRejection = (event: AttendanceAction) => {
    try {
      saveQueue(readQueue().filter(item => item.shiftId !== event.shiftId || item.action !== event.action || !item.rejected));
    } catch {
      setMessage('Unable to update local attendance storage.');
    }
  };

  return <section className="rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
    <div className="flex justify-between gap-3"><h2 className="font-semibold">My roster</h2>
      <button type="button" className="text-sm underline" onClick={() => { void reload(); void flush(); }}>Refresh and sync</button></div>
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    {queue.map(event => <div key={event.shiftId + ':' + event.action} className="mt-2 rounded border p-2 text-sm">
      {event.post} · Clock-{event.action} · {event.rejected || 'Awaiting server confirmation'}
      {event.rejected && <button type="button" className="ml-2 underline" onClick={() => dismissRejection(event)}>Dismiss</button>}
    </div>)}
    {shifts?.length === 0 && <p className="mt-2 text-sm">No upcoming shifts linked to your account.</p>}
    {shifts?.map(shift => {
      const arrival = queue.find(item => item.shiftId === shift.id && item.action === 'in');
      const departure = queue.find(item => item.shiftId === shift.id && item.action === 'out');
      const canLeave = (shift.status === 'ACTIVE' && shift.clockedInAt) ||
        (shift.status === 'SCHEDULED' && arrival && !arrival.rejected);
      return <div key={shift.id} className="mt-3 flex items-center justify-between gap-3 border-t pt-3 text-sm">
        <div><strong>{shift.post}</strong><p>{shift.startsAt && new Date(shift.startsAt).toLocaleString()} · {shift.status}</p></div>
        {shift.status === 'SCHEDULED' && !arrival && <button type="button" className="rounded-lg border px-3 py-2"
          onClick={() => record(shift, 'in')}>Clock in</button>}
        {canLeave && !departure && <button type="button" className="rounded-lg border px-3 py-2"
          onClick={() => record(shift, 'out')}>Clock out</button>}
      </div>;
    })}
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
