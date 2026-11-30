import { ChangeEvent, DragEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Upload, X } from 'lucide-react';
import {
  Guard,
  IncidentPhoto,
  IncidentSeverity,
  SiteConfig,
} from '../types';
import { IncidentPhotoGridPreview } from './IncidentPhotoGridPreview';

export interface IncidentPrefill {
  title: string;
  zone: string;
  severity: IncidentSeverity;
  description: string;
  assignedGuardId?: string;
}

interface LogIncidentModalProps {
  isOpen: boolean;
  site: SiteConfig;
  guards: Guard[];
  defaultGuardId?: string | null;
  prefill?: IncidentPrefill | null;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    zone: string;
    severity: IncidentSeverity;
    reportedAt: string;
    assignedGuardId: string;
    description: string;
    photoEvidence: IncidentPhoto[];
  }) => void;
}

function getCurrentLocalDateTimeInput(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function LogIncidentModal({
  isOpen,
  site,
  guards,
  defaultGuardId,
  prefill,
  onClose,
  onSubmit,
}: LogIncidentModalProps) {
  const initialGuardId =
    defaultGuardId && guards.some((g) => g.id === defaultGuardId)
      ? defaultGuardId
      : guards[0]?.id ?? '';

  const [title, setTitle] = useState('');
  const [zone, setZone] = useState(site.zoneOptions[0] ?? 'Main Entrance');
  const [severity, setSeverity] = useState<IncidentSeverity>(IncidentSeverity.MEDIUM);
  const [timestampInput, setTimestampInput] = useState(getCurrentLocalDateTimeInput);
  const [assignedGuardId, setAssignedGuardId] = useState(initialGuardId);
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<IncidentPhoto[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setTimestampInput(getCurrentLocalDateTimeInput());
      if (prefill) {
        setTitle(prefill.title);
        setZone(prefill.zone);
        setSeverity(prefill.severity);
        setDescription(prefill.description);
        if (prefill.assignedGuardId) {
          setAssignedGuardId(prefill.assignedGuardId);
        }
      } else {
        setTitle('');
        setZone(site.zoneOptions[0] ?? 'Main Entrance');
        setSeverity(IncidentSeverity.MEDIUM);
        setDescription('');
        setAssignedGuardId(initialGuardId);
      }
      setPhotos([]);
      setUploadError(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, prefill, site.id, site.zoneOptions, initialGuardId]);

  if (!isOpen) return null;

  const processFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);

    const files = Array.from(fileList);
    const remainingSlots = 5 - photos.length;
    if (remainingSlots <= 0) {
      setUploadError('Maximum of 5 photo evidence attachments per incident.');
      return;
    }

    const accepted = files.slice(0, remainingSlots);
    accepted.forEach((file) => {
      if (!file.type.startsWith('image/')) {
        setUploadError(`Skipped "${file.name}" — only image files are supported.`);
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setUploadError(`"${file.name}" exceeds the 5 MB image limit.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setPhotos((prev) => [
            ...prev,
            {
              id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: file.name,
              dataUrl: reader.result as string,
              sizeLabel: formatFileSize(file.size),
            },
          ]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    processFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    processFiles(e.dataTransfer.files);
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;

    const formattedTime = timestampInput.includes('T')
      ? `${timestampInput.split('T')[1]}:00`
      : timestampInput;

    onSubmit({
      title: title.trim(),
      zone,
      severity,
      reportedAt: formattedTime,
      assignedGuardId: assignedGuardId || guards[0]?.id || '',
      description: description.trim(),
      photoEvidence: photos,
    });

    setTitle('');
    setDescription('');
    setPhotos([]);
    setUploadError(null);
    onClose();
  };

  const severityOptions: { value: IncidentSeverity; label: string }[] = [
    { value: IncidentSeverity.LOW, label: 'Low' },
    { value: IncidentSeverity.MEDIUM, label: 'Medium' },
    { value: IncidentSeverity.HIGH, label: 'High' },
    { value: IncidentSeverity.CRITICAL, label: 'Critical' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-incident-title"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="log-incident-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Log Security Incident
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {site.name} · Pin to map and attach photo evidence
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Incident Title */}
          <div>
            <label
              htmlFor="incident-title"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Incident Summary
            </label>
            <input
              id="incident-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Damaged perimeter padlock at East Gate"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Severity Segmented Selector */}
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Severity Level
            </span>
            <div className="grid grid-cols-4 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              {severityOptions.map((opt) => {
                const active = severity === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSeverity(opt.value)}
                    className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? opt.value === IncidentSeverity.CRITICAL
                          ? 'bg-red-600 text-white'
                          : opt.value === IncidentSeverity.HIGH
                          ? 'bg-amber-600 text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Zone, Reporting Guard, and Timestamp */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="incident-guard"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Reporting / Assigned Guard
              </label>
              <select
                id="incident-guard"
                value={assignedGuardId}
                onChange={(e) => setAssignedGuardId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              >
                {guards.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.callsign} · {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="incident-zone"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Facility Zone
              </label>
              <select
                id="incident-zone"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              >
                {site.zoneOptions.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="incident-timestamp"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Incident Timestamp
            </label>
            <input
              id="incident-timestamp"
              type="datetime-local"
              required
              value={timestampInput}
              onChange={(e) => setTimestampInput(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="incident-description"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Field Description & Observations
            </label>
            <textarea
              id="incident-description"
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what was observed, persons or vehicles involved, and immediate containment taken..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none resize-y"
            />
          </div>

          {/* Photo Evidence Upload & Grid Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Photo Evidence (Up to 5 images)
              </span>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={photos.length >= 5}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Capture Photo</span>
              </button>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`border border-dashed rounded-lg p-3.5 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/60 hover:border-slate-400 dark:hover:border-slate-600'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-1">
                <Upload className="h-4 w-4 text-slate-400" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Upload or drag photo evidence here
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  PNG, JPG, or WEBP up to 5 MB each
                </p>
              </div>
            </div>

            {uploadError && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {uploadError}
              </p>
            )}

            <IncidentPhotoGridPreview
              photos={photos}
              maxPhotos={5}
              onRemovePhoto={handleRemovePhoto}
              onClearAll={() => setPhotos([])}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Submit Incident Report</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
