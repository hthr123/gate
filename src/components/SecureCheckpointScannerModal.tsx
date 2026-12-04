import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Nfc, QrCode, X } from 'lucide-react';
import type { Checkpoint, CheckpointScanSubmission, Guard, SiteConfig } from '../types';

interface SecureCheckpointScannerModalProps {
  site: SiteConfig;
  checkpoints: Checkpoint[];
  guards: Guard[];
  preselectedCheckpointId?: string | null;
  onScanComplete: (submission: CheckpointScanSubmission) => Promise<void>;
  onClose: () => void;
}

export function SecureCheckpointScannerModal({
  site, checkpoints, guards, preselectedCheckpointId, onScanComplete, onClose,
}: SecureCheckpointScannerModalProps) {
  const [checkpointId, setCheckpointId] = useState(preselectedCheckpointId || checkpoints[0]?.id || '');
  const [guardId, setGuardId] = useState(guards.find((g) => g.status === 'ON_PATROL')?.id || guards[0]?.id || '');
  const [payload, setPayload] = useState('');
  const [method, setMethod] = useState<'NFC' | 'QR'>('QR');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraSupported, setCameraSupported] = useState(true);
  const nfcScanRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const detectorRef = useRef<{ detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } | null>(null);

  const stopCamera = () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
  };

  useEffect(() => () => {
    nfcScanRef.current?.abort();
    nfcScanRef.current = null;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const startCamera = async () => {
    setError('');
    const Detector = (window as Window & { BarcodeDetector?: new (options?: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setCameraSupported(false);
      setError('Live QR scanning is not supported by this browser. Paste the QR payload instead.');
      return;
    }
    try {
      const detector = new Detector({ formats: ['qr_code'] });
      detectorRef.current = detector;
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      if (!videoRef.current) { stream.getTracks().forEach((track) => track.stop()); streamRef.current = null; return; }
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraActive(true);
      const scanFrame = async () => {
        const video = videoRef.current;
        if (!video || !streamRef.current) return;
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          try {
            const hits = await detector.detect(video);
            const value = hits.find((hit) => typeof hit.rawValue === 'string' && hit.rawValue.trim())?.rawValue;
            if (value) {
              setPayload(value);
              setMethod('QR');
              stopCamera();
              return;
            }
          } catch {
            setError('Could not decode this QR image. Try better lighting or paste the QR payload.');
          }
        }
        if (streamRef.current) frameRef.current = requestAnimationFrame(() => { void scanFrame(); });
      };
      frameRef.current = requestAnimationFrame(() => { void scanFrame(); });
    } catch (err) {
      stopCamera();
      setError(err instanceof Error ? err.message : 'Camera access failed. Check permissions or paste the QR payload.');
    }
  };

  const selected = checkpoints.find((cp) => cp.id === checkpointId);
  const guard = guards.find((item) => item.id === guardId);

  const extractCredential = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) throw new Error('Scan or paste a checkpoint QR payload first.');
    try {
      const parsed = JSON.parse(trimmed) as { app?: string; siteId?: string; checkpointId?: string; credential?: string };
      if (parsed.app !== 'watchpost' || parsed.siteId !== site.id ||
          parsed.checkpointId !== checkpointId || typeof parsed.credential !== 'string') {
        throw new Error('This QR label is for a different site or checkpoint.');
      }
      return parsed.credential;
    } catch (err) {
      if (err instanceof Error && err.message.includes('different site')) throw err;
      if (trimmed.startsWith('{')) throw new Error('QR payload is not a valid Watchpost checkpoint label.');
      return trimmed;
    }
  };

  const readNfc = async () => {
    setError('');
    const Reader = (window as Window & { NDEFReader?: new () => {
      scan: (options: { signal: AbortSignal }) => Promise<void>;
      addEventListener: (name: string, listener: (event: { message: { records: Array<{ recordType: string; data: DataView | null; encoding: string | null }> } }) => void, options?: { once?: boolean }) => void;
    } }).NDEFReader;
    if (!Reader) {
      setError('Web NFC is not supported in this browser. Use the QR fallback instead.');
      return;
    }
    if (nfcScanRef.current) return;
    const controller = new AbortController();
    nfcScanRef.current = controller;
    setReading(true);

    const finish = () => {
      if (nfcScanRef.current !== controller) return;
      nfcScanRef.current = null;
      controller.abort();
      setReading(false);
    };

    try {
      const reader = new Reader();
      reader.addEventListener('reading', (event) => {
        if (controller.signal.aborted) return;
        try {
          const record = event.message.records.find(item => item.recordType === 'text' && item.data);
          if (!record?.data) throw new Error('The NFC tag has no text record.');
          const decoded = new TextDecoder(record.encoding ?? 'utf-8', { fatal: true }).decode(record.data);
          if (!decoded.trim()) throw new Error('The NFC tag contains an empty text record.');
          setPayload(decoded);
          setMethod('NFC');
        } catch (error) {
          setError(error instanceof Error ? error.message : 'Could not decode the NFC tag.');
        } finally {
          finish();
        }
      }, { once: true });
      await reader.scan({ signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) return;
      finish();
      setError(error instanceof Error ? error.message : 'Could not read the NFC tag. Check browser permissions and NFC settings.');
    }
  };

  const submit = async () => {
    if (!selected || !guard) {
      setError('Select a checkpoint and assigned guard.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const credential = extractCredential(payload);
      await onScanComplete({
        checkpointId, guardId, guardName: guard.name, guardCallsign: guard.callsign,
        scannedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        gpsVerified: false, checklist: [], credential, method,
      });
      stopCamera();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process checkpoint scan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="secure-scan-title" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/75 p-3 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div><h2 id="secure-scan-title" className="text-sm font-semibold">Secure patrol checkpoint scan</h2><p className="mt-1 text-xs text-slate-500">{site.name}</p></div>
          <button type="button" onClick={() => { stopCamera(); onClose(); }} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium">Checkpoint
              <select value={checkpointId} onChange={(e) => { setCheckpointId(e.target.value); setPayload(''); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                {checkpoints.map((cp) => <option key={cp.id} value={cp.id}>{cp.code} · {cp.label}</option>)}
              </select>
            </label>
            <label className="block text-xs font-medium">Guard
              <select value={guardId} onChange={(e) => setGuardId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                {guards.map((item) => <option key={item.id} value={item.id}>{item.callsign} · {item.name}</option>)}
              </select>
            </label>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold"><QrCode className="h-4 w-4" />Read the physical checkpoint label</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button type="button" onClick={() => { setMethod('NFC'); void readNfc(); }} disabled={reading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"><Nfc className="h-4 w-4" />{reading ? 'Tap tag now…' : 'Read NFC tag'}</button>
              <button type="button" onClick={() => { setMethod('QR'); void startCamera(); }} disabled={cameraActive} className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200"><QrCode className="h-4 w-4" />{cameraActive ? 'Camera scanning…' : 'Scan with camera'}</button>
              <button type="button" onClick={() => { stopCamera(); setMethod('QR'); }} className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${method === 'QR' ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200' : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'}`}><QrCode className="h-4 w-4" />Paste QR</button>
            </div>
            {cameraActive && <div className="mt-3 overflow-hidden rounded-lg bg-black"><video ref={videoRef} muted playsInline className="aspect-video w-full object-cover" aria-label="Live checkpoint QR camera preview" /><button type="button" onClick={stopCamera} className="w-full bg-slate-900 px-3 py-2 text-xs text-white">Stop camera</button></div>}
            <label className="mt-3 block text-xs font-medium">QR scanner output / NFC text payload
              <textarea value={payload} onChange={(e) => setPayload(e.target.value)} rows={4} placeholder="Scan with the camera, paste a Watchpost QR payload, or read an NFC tag above." className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900" />
            </label>
            <p className="mt-2 text-[11px] text-slate-500">Camera QR scanning requires HTTPS, camera permission and browser BarcodeDetector support. {cameraSupported ? 'If unavailable, paste the QR payload.' : 'This browser does not expose QR camera decoding; paste the QR payload instead.'} NFC reading requires a supported Android browser and HTTPS.</p>
          </div>
          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200"><AlertTriangle className="h-4 w-4 shrink-0" /><p>Checkpoint secrets are bearer credentials. A valid tag proves possession of the secret, not that a person is physically present. NFC tags and QR labels can be copied.</p></div>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
        </div>
        <div className="flex justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/50">
          <button type="button" onClick={() => { stopCamera(); onClose(); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700">Cancel</button>
          <button type="button" onClick={submit} disabled={busy || !payload.trim()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"><CheckCircle2 className="h-4 w-4" />Verify checkpoint scan</button>
        </div>
      </div>
    </div>
  );
}
