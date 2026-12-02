import { useEffect, useRef, useState } from 'react';
import type { Checkpoint } from '../types';

type GuardOption = { uid: string; name: string | null };
type Secret = { kind: 'card' | 'reader'; value: string };
type Props = {
  base: string;
  checkpoints: Checkpoint[];
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
};

export function CardReaderProvisioning({ base, checkpoints, authedFetch }: Props) {
  const [open, setOpen] = useState(false);
  return <details className="rounded-xl border p-4" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Guard cards and checkpoint readers</summary>
    {open && <ProvisioningForm base={base} checkpoints={checkpoints} authedFetch={authedFetch} />}
  </details>;
}

function ProvisioningForm({ base, checkpoints, authedFetch }: Props) {
  const writeController = useRef<AbortController | null>(null);
  useEffect(() => () => writeController.current?.abort(), []);
  const [guards, setGuards] = useState<GuardOption[]>([]);
  const [guardUid, setGuardUid] = useState('');
  const [checkpointId, setCheckpointId] = useState('');
  const [secret, setSecret] = useState<Secret | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void authedFetch(base + '/guard-cards', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Unable to load active guards.');
      const data = await response.json() as { guards: GuardOption[] };
      if (!controller.signal.aborted) setGuards(data.guards);
    }).catch(() => {
      if (!controller.signal.aborted) setMessage('Unable to load active guards.');
    });
    return () => controller.abort();
  }, [authedFetch, base]);

  async function issue(kind: Secret['kind']) {
    if (busy || !confirmed) return;
    setConfirmed(false);
    setBusy(true);
    setMessage('');
    setSecret(null);
    try {
      const response = kind === 'card'
        ? await authedFetch(base + '/guard-cards', { method: 'POST', body: JSON.stringify({ guardUid }) })
        : await authedFetch(base + '/checkpoints/' + encodeURIComponent(checkpointId) + '/reader', { method: 'POST' });
      const data = await response.json() as { cardKey?: string; readerKey?: string; error?: string };
      const value = kind === 'card' ? data.cardKey : data.readerKey;
      if (!response.ok || !value) throw new Error(data.error || 'Unable to issue credential.');
      setSecret({ kind, value });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to issue credential.');
    } finally {
      setBusy(false);
    }
  }

  async function writeCard() {
    if (secret?.kind !== 'card' || busy) return;
    const Writer = (window as Window & { NDEFReader?: new () => {
      write: (message: { records: { recordType: string; data: string }[] }, options: { signal: AbortSignal }) => Promise<void>;
    } }).NDEFReader;
    if (!Writer) {
      setMessage('Use an NFC writing device to write the card key as a text record.');
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    writeController.current = controller;
    setMessage('Hold a writable NFC card near this device.');
    try {
      await new Writer().write({ records: [{ recordType: 'text', data: secret.value }] }, { signal: controller.signal });
      setSecret(null);
      setMessage('Guard card written. Test it at its checkpoint reader.');
    } catch {
      if (!controller.signal.aborted) setMessage('Unable to write the guard card. Check NFC permissions and try again.');
    } finally {
      writeController.current = null;
      setBusy(false);
    }
  }

  return <div className="mt-3 space-y-3 text-sm">
    <p>Issuing a key replaces the existing key for that guard or checkpoint. The previous credential will stop working.</p>
    <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} /><span>I confirm that I am ready to replace the selected credential and configure the physical device.</span></label>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Guard" className="rounded-lg border bg-transparent p-2" value={guardUid} disabled={busy} onChange={event => { setGuardUid(event.target.value); setConfirmed(false); }}>
        <option value="">Select guard</option>
        {guards.map(guard => <option key={guard.uid} value={guard.uid}>{guard.name || guard.uid}</option>)}
      </select>
      <button type="button" disabled={busy || !guardUid || !confirmed} className="rounded-lg border p-2 disabled:opacity-50" onClick={() => void issue('card')}>Issue guard card</button>
    </div>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Checkpoint" className="rounded-lg border bg-transparent p-2" value={checkpointId} disabled={busy} onChange={event => { setCheckpointId(event.target.value); setConfirmed(false); }}>
        <option value="">Select checkpoint</option>
        {checkpoints.map(checkpoint => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.label}</option>)}
      </select>
      <button type="button" disabled={busy || !checkpointId || !confirmed} className="rounded-lg border p-2 disabled:opacity-50" onClick={() => void issue('reader')}>Issue reader key</button>
    </div>
    {secret && <div className="space-y-2 rounded-lg border p-3">
      <p>{secret.kind === 'card' ? 'Card key. Write this as the NFC text record.' : 'Reader key. Copy it into the reader configuration.'} This key is shown once.</p>
      <code className="break-all select-all">{secret.value}</code>
      <div className="flex gap-2">
        {secret.kind === 'card' && <button type="button" className="rounded-lg border p-2" disabled={busy} onClick={() => void writeCard()}>Write NFC card</button>}
        <button type="button" className="rounded-lg border p-2" disabled={busy} onClick={() => setSecret(null)}>Hide key</button>
      </div>
    </div>}
    {message && <p role="status">{message}</p>}
  </div>;
}
