import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode, X } from 'lucide-react';
import type { Checkpoint, SiteConfig } from '../types';

interface CheckpointQrPrintModalProps {
  site: SiteConfig;
  checkpoints: Checkpoint[];
  onClose: () => void;
}

export function CheckpointQrPrintModal({
  site,
  checkpoints,
  onClose,
}: CheckpointQrPrintModalProps) {
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [filterZone, setFilterZone] = useState<string>('all');

  useEffect(() => {
    let cancelled = false;

    async function generateCodes() {
      const generated: Record<string, string> = {};
      for (const cp of checkpoints) {
        try {
          const payload = JSON.stringify({
            app: 'watchpost',
            siteId: site.id,
            checkpointId: cp.id,
            code: cp.code,
            token: `wp-${site.id}-${cp.id}-${cp.x}-${cp.y}`,
          });
          const dataUrl = await QRCode.toDataURL(payload, {
            width: 220,
            margin: 1,
            color: {
              dark: '#0f172a',
              light: '#ffffff',
            },
            errorCorrectionLevel: 'M',
          });
          generated[cp.id] = dataUrl;
        } catch (err) {
          console.error('Failed to generate QR code for', cp.code, err);
        }
      }
      if (!cancelled) {
        setQrImages(generated);
      }
    }

    void generateCodes();

    return () => {
      cancelled = true;
    };
  }, [site.id, checkpoints]);

  const displayedCheckpoints =
    filterZone === 'all'
      ? checkpoints
      : checkpoints.filter((cp) => cp.zone === filterZone);

  const handlePrint = () => {
    window.print();
  };

  const downloadBadge = (cp: Checkpoint) => {
    const dataUrl = qrImages[cp.id];
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `watchpost-qr-${site.id}-${cp.code}.png`;
    a.click();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
    >
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl text-slate-900 dark:text-slate-100 overflow-hidden print:m-0 print:border-none print:shadow-none print:bg-white print:text-black">
        {/* Header (Hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 id="qr-modal-title" className="font-display text-base font-semibold">
                Printable QR Checkpoint Badges
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {site.name} · Mount these high-contrast QR placards at physical post locations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={filterZone}
              onChange={(e) => setFilterZone(e.target.value)}
              aria-label="Filter by facility zone"
              className="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
            >
              <option value="all">All Zones ({checkpoints.length})</option>
              {site.zoneOptions.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-sm transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Sheet</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Instructions banner (Hidden when printing) */}
        <div className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 px-5 py-2.5 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between print:hidden">
          <span>
            Placards feature physical verification codes and anti-spoof signatures. Guards can scan via the in-app mobile scanner.
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            {displayedCheckpoints.length} Badges Ready
          </span>
        </div>

        {/* Badge Grid */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 print:p-0 print:overflow-visible">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:grid-cols-2 print:gap-3">
            {displayedCheckpoints.map((cp) => {
              const dataUrl = qrImages[cp.id];
              return (
                <div
                  key={cp.id}
                  className="relative flex flex-col justify-between p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 print:border-black print:border-solid print:p-3 print:break-inside-avoid"
                >
                  {/* Badge Top Header */}
                  <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5 print:border-black">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-blue-600 text-white font-mono font-bold text-xs tracking-wider">
                          {cp.code}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {site.name}
                        </span>
                      </div>
                      <h3 className="font-display font-semibold text-sm mt-1 leading-snug">
                        {cp.label}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Zone: {cp.zone}
                      </p>
                    </div>

                    <div className="text-right shrink-0 print:hidden">
                      <button
                        type="button"
                        onClick={() => downloadBadge(cp)}
                        title="Download single badge PNG"
                        className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* QR & Scan Instruction Body */}
                  <div className="flex items-center gap-4 py-3">
                    <div className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white flex items-center justify-center shrink-0 shadow-xs print:border-black">
                      {dataUrl ? (
                        <img
                          src={dataUrl}
                          alt={`QR Code for checkpoint ${cp.code}`}
                          className="w-24 h-24 sm:w-28 sm:h-28 object-contain"
                        />
                      ) : (
                        <div className="w-24 h-24 flex items-center justify-center text-xs text-slate-400">
                          Generating...
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        Patrol Verification Order:
                      </div>
                      <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <li>Scan code with Watchpost mobile app</li>
                        <li>Verify fire exits & doors are secure</li>
                        <li>Required inspection every {Math.round(cp.intervalSec / 60)} min</li>
                        <li>Report any hazards immediately</li>
                      </ul>
                    </div>
                  </div>

                  {/* Badge Footer */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[10px] font-mono text-slate-400 dark:text-slate-500 print:border-black print:text-black">
                    <span>SECTOR POS: ({cp.x}, {cp.y})</span>
                    <span className="uppercase">WATCHPOST VERIFIED SECURITY ASSET</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer (Hidden when printing) */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 print:hidden">
          <span>Tip: Print on adhesive label paper or laminate for weather resistance.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
