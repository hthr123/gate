import { useState } from 'react';
import { Expand, Image as ImageIcon, Trash2, X } from 'lucide-react';
import type { IncidentPhoto } from '../types';

interface IncidentPhotoGridPreviewProps {
  photos: IncidentPhoto[];
  maxPhotos?: number;
  onRemovePhoto: (id: string) => void;
  onClearAll?: () => void;
}

export function IncidentPhotoGridPreview({
  photos,
  maxPhotos = 5,
  onRemovePhoto,
  onClearAll,
}: IncidentPhotoGridPreviewProps) {
  const [inspectPhoto, setInspectPhoto] = useState<IncidentPhoto | null>(null);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Captured Evidence Preview
        </span>
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {photos.length}/{maxPhotos} ready
          </span>
          {photos.length > 1 && onClearAll && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      {photos.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-3 py-3 flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
          <ImageIcon className="h-4 w-4 text-slate-400 shrink-0" />
          <span>
            No images captured yet. Thumbnails will appear here for review before submission.
          </span>
        </div>
      ) : (
        <div
          className="grid grid-cols-2 sm:grid-cols-3 gap-2.5"
          role="list"
          aria-label="Captured incident photo thumbnails"
        >
          {photos.map((photo, index) => (
            <div
              key={photo.id}
              role="listitem"
              className="relative group rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-950 flex flex-col"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-200 dark:bg-slate-900">
                <img
                  src={photo.dataUrl}
                  alt={photo.name}
                  className="h-full w-full object-cover"
                />

                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/75 font-mono text-[10px] font-medium text-white tabular-nums">
                  #{index + 1}
                </span>

                <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectPhoto(photo);
                    }}
                    className="p-1 rounded bg-slate-950/75 text-white hover:bg-blue-600 transition-colors"
                    aria-label={`Inspect ${photo.name}`}
                    title="Preview full image"
                  >
                    <Expand className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (inspectPhoto?.id === photo.id) {
                        setInspectPhoto(null);
                      }
                      onRemovePhoto(photo.id);
                    }}
                    className="p-1 rounded bg-slate-950/75 text-white hover:bg-red-600 transition-colors"
                    aria-label={`Remove ${photo.name}`}
                    title="Remove photo"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="px-2 py-1.5 flex items-center justify-between gap-1.5 text-[11px] bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
                <span className="truncate text-slate-700 dark:text-slate-300 font-medium">
                  {photo.name}
                </span>
                <span className="font-mono text-slate-400 shrink-0 tabular-nums">
                  {photo.sizeLabel}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full-size Preview Lightbox */}
      {inspectPhoto && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/85"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview of ${inspectPhoto.name}`}
          onClick={() => setInspectPhoto(null)}
        >
          <div
            className="max-w-2xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {inspectPhoto.name}
                </p>
                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {inspectPhoto.sizeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectPhoto(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="Close image preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-slate-950 flex items-center justify-center max-h-[70vh] overflow-hidden">
              <img
                src={inspectPhoto.dataUrl}
                alt={inspectPhoto.name}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
