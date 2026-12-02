import { useRef, useState } from 'react';
import type { IncidentPhoto } from '../types';
import { Camera, ImagePlus } from 'lucide-react';

export const MAX_SUPERVISOR_PHOTOS = 3;
const MAX_ENCODED_LENGTH = 500000;

async function preparePhoto(file: File): Promise<IncidentPhoto> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size > 20 * 1024 * 1024) {
    throw new Error('Choose a supported image under 20 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || !image.naturalWidth || !image.naturalHeight) throw new Error('Unable to decode this image.');
    let dataUrl = '';
    for (const edge of [1600, 1200, 900, 640]) {
      const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      if (dataUrl.startsWith('data:image/jpeg;base64,') && dataUrl.length <= MAX_ENCODED_LENGTH) {
        return { id: crypto.randomUUID(), name: (file.name || 'Incident photo').slice(0, 160), dataUrl, sizeLabel: Math.round(dataUrl.length * 0.75 / 1024) + ' KB' };
      }
    }
    throw new Error('Photo is too large after compression. Try a smaller image.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function SupervisorIncidentPhotos({ photos, onChange, busy, onBusy, disabled = false }: {
  photos: IncidentPhoto[];
  onChange: (photos: IncidentPhoto[]) => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  const [error, setError] = useState('');
  const add = async (file: File | undefined) => {
    if (!file || disabled || running.current || photos.length >= MAX_SUPERVISOR_PHOTOS) return;
    running.current = true;
    onBusy(true); setError('');
    try { onChange([...photos, await preparePhoto(file)]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to prepare photo.'); }
    finally { running.current = false; onBusy(false); }
  };
  const blocked = disabled || busy || photos.length >= MAX_SUPERVISOR_PHOTOS;
  return <section className="space-y-3 rounded-xl border border-slate-500/40 p-3">
    <h3 className="text-sm font-semibold">Photo evidence ({photos.length}/{MAX_SUPERVISOR_PHOTOS})</h3>
    <p className="text-xs opacity-80">Optional. Take a photo or attach an existing image. Images are compressed for mobile upload.</p>
    <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={e=>{ const file=e.target.files?.[0]; e.target.value=''; void add(file); }}/>
    <input ref={gallery} type="file" accept="image/*" hidden onChange={e=>{ const file=e.target.files?.[0]; e.target.value=''; void add(file); }}/>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" disabled={blocked} onClick={()=>camera.current?.click()} className="flex items-center justify-center gap-2 rounded-lg border px-2 py-3 text-sm disabled:opacity-40"><Camera size={18}/> Take photo</button>
      <button type="button" disabled={blocked} onClick={()=>gallery.current?.click()} className="flex items-center justify-center gap-2 rounded-lg border px-2 py-3 text-sm disabled:opacity-40"><ImagePlus size={18}/> Add from gallery</button>
    </div>
    {busy && <p role="status" className="text-sm">Preparing image…</p>}
    {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    <div className="grid grid-cols-2 gap-2">{photos.map(photo=><div key={photo.id} className="space-y-1"><img src={photo.dataUrl} alt={photo.name} className="aspect-video w-full rounded object-contain"/><button type="button" disabled={disabled || busy} onClick={()=>onChange(photos.filter(p=>p.id!==photo.id))} className="text-sm underline">Remove photo</button></div>)}</div>
  </section>;
}
