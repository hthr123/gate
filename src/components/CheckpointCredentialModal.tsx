import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, Nfc, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { Checkpoint, SiteConfig } from '../types';

interface CheckpointCredentialModalProps {
  site: SiteConfig;
  checkpoint: Checkpoint;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onClose: () => void;
}

interface ProvisionResponse {
  credential?: string;
  createdAt?: string;
  warning?: string;
  error?: string;
}

export function CheckpointCredentialModal({
  site,
  checkpoint,
  authedFetch,
  onClose,
}: CheckpointCredentialModalProps) {
  const [credential, setCredential] = useState('');
  const [qrImage, setQrImage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!credential) {
      setQrImage('');
      return;
    }
    const payload = JSON.stringify({
      app: 'watchpost',
      version: 1,
      siteId: site.id,
      checkpointId: checkpoint.id,
      code: checkpoint.code,
      credential,
      method: 'QR',
    });
    void QRCode.toDataURL(payload, {
      width: 420,
      margin: 2,
      errorCorrectionLevel: 'H',
    }).then((value) => {
      if (!cancelled) setQrImage(value);
    }).catch(() => {
      if (!cancelled) setError('Could not generate the QR label. The credential remains visible for copying.');
    });
    return () => { cancelled = true; };
  }, [credential, site.id, checkpoint.id, checkpoint.code]);

  const provision = async () => {
    setBusy(true);
    setError('');
    setCredential('');
    setCopied(false);
    try {
      const response = await authedFetch(
        `/api/ops/checkpoints/${encodeURIComponent(site.id)}/${encodeURIComponent(checkpoint.id)}/credential`,
        { method: 'POST' },
      );
      const data = await response.json() as ProvisionResponse;
      if (!response.ok || !data.credential) {
        throw new Error(data.error || 'Credential provisioning failed.');
      }
      setCredential(data.credential);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credential provisioning failed.');
    } finally {
      setBusy(false);
    }
  };

  const copyCredential = async () => {
    try {
      await navigator.clipboard.writeText(credential);
      setCopied(true);
    } catch {
      setError('Clipboard access was blocked. Select and copy the credential manually.');
    }
  };

  const downloadQr = () => {
    if (!qrImage) return;
    const link = document.createElement('a');
    link.href = qrImage;
    link.download = `watchpost-${site.id}-${checkpoint.code}-secure-qr.png`;
    link.click();
  };

  const writeNfc = async () => {
    const Writer = (window as Window & { NDEFReader?: new () => { write: (message: { records: Array<{ recordType: string; data: string }> }) => Promise<void> } }).NDEFReader;
    if (!Writer) {
      setError('Web NFC writing is not supported in this browser. Download and print the QR fallback instead.');
      return;
    }
    try {
      const writer = new Writer();
      const nfcPayload = JSON.stringify({
        app: 'watchpost', version: 1, siteId: site.id,
        checkpointId: checkpoint.id, code: checkpoint.code,
        credential, method: 'NFC',
      });
      await writer.write({ records: [{ recordType: 'text', data: nfcPayload }] });
      setError('NFC tag programmed successfully. Test it with the patrol scanner before mounting it.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not write the NFC tag.');
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="checkpoint-credential-title" className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 id="checkpoint-credential-title" className="text-sm font-semibold">Secure checkpoint tag</h2>
            <p className="mt-1 text-xs text-slate-500">{checkpoint.code} · {checkpoint.label}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-4 p-5">
          <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
            <ShieldCheck className="h-5 w-5 shrink-0" />
            <p>Generating a replacement immediately revokes the previous tag. Treat the QR label and credential as secrets: anyone who copies them may be able to submit a scan.</p>
          </div>
          {!credential ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">Create a random checkpoint secret and generate a printable QR label. The server stores only its hash and will not show it again.</p>
              <button type="button" onClick={provision} disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
                {busy ? 'Generating secure credential…' : 'Generate / rotate checkpoint tag'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex justify-center rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700">
                {qrImage ? <img src={qrImage} alt={`Secure QR label for ${checkpoint.code}`} className="h-64 w-64 max-w-full object-contain" /> : <span className="p-16 text-xs text-slate-500">Preparing QR label…</span>}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">One-time credential</label>
                <textarea readOnly value={credential} rows={3} className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={writeNfc} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><Nfc className="h-3.5 w-3.5" />Write NFC tag</button>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button type="button" onClick={copyCredential} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><Copy className="h-3.5 w-3.5" />{copied ? 'Copied' : 'Copy secret'}</button>
                <button type="button" onClick={downloadQr} disabled={!qrImage} className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"><Download className="h-3.5 w-3.5" />Download QR</button>
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-300">Save or print this label now. Closing this window loses the raw secret. If it is lost, rotate again and replace the physical tag.</p>
            </div>
          )}
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
        </div>
        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/50">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800">Close</button>
        </div>
      </div>
    </div>
  );
}
