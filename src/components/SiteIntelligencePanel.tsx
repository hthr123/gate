import { useEffect, useState } from 'react';
import {
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
} from 'lucide-react';
import type { SiteConfig, SiteMapsBriefing } from '../types';
import { SiteGoogleMapCard } from './SiteGoogleMapCard';

interface SiteIntelligencePanelProps {
  site: SiteConfig;
  briefing?: SiteMapsBriefing;
  onFetchBriefing: (coords?: {
    latitude: number;
    longitude: number;
  }) => Promise<void>;
  onSaveSiteLocation?: (updates: {
    latitude: number;
    longitude: number;
    address?: string;
  }) => void;
}

export function SiteIntelligencePanel({
  site,
  briefing,
  onFetchBriefing,
  onSaveSiteLocation,
}: SiteIntelligencePanelProps) {
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deviceCoords, setDeviceCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(
    typeof site.latitude === 'number' && typeof site.longitude === 'number'
      ? { latitude: site.latitude, longitude: site.longitude }
      : null
  );

  useEffect(() => {
    setError(null);
    if (typeof site.latitude === 'number' && typeof site.longitude === 'number') {
      const nextLat = site.latitude;
      const nextLng = site.longitude;
      setDeviceCoords((prev) =>
        prev && prev.latitude === nextLat && prev.longitude === nextLng
          ? prev
          : { latitude: nextLat, longitude: nextLng }
      );
    } else {
      setDeviceCoords((prev) => (prev === null ? prev : null));
    }
  }, [site.id, site.latitude, site.longitude]);

  const handleLoad = async (coords?: {
    latitude: number;
    longitude: number;
  }) => {
    setLoading(true);
    setError(null);
    try {
      await onFetchBriefing(coords ?? deviceCoords ?? undefined);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to retrieve area intelligence.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUseDeviceGps = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        };
        setDeviceCoords(coords);
        setLocating(false);
        void handleLoad(coords);
      },
      () => {
        setLocating(false);
        setError('Location permission denied or unavailable.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const paragraphs = (briefing?.summary || '')
    .split(/\n+/)
    .map((line) => line.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim())
    .filter(Boolean);

  return (
    <section
      aria-label="Google Maps Site Locator & Emergency Proximity"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Google Maps Site Locator &amp; Emergency Proximity
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {site.address}
            {deviceCoords && (
              <span className="font-mono ml-2">
                ({deviceCoords.latitude}, {deviceCoords.longitude})
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUseDeviceGps}
            disabled={locating || loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {locating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Navigation className="h-3.5 w-3.5" />
            )}
            <span>Use My GPS</span>
          </button>

          <button
            type="button"
            onClick={() => handleLoad()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>
              {briefing ? 'Refresh Map Briefing' : 'Lookup Nearby Responders'}
            </span>
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Interactive Google Map View / Pin Locator */}
        <SiteGoogleMapCard
          site={site}
          onSaveSiteLocation={onSaveSiteLocation}
        />

        {error && (
          <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {!briefing && !loading && (
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Query Google Maps data for nearest hospitals, police precincts, fire stations, and access corridors around <span className="font-medium text-slate-700 dark:text-slate-200">{site.name}</span>.
          </p>
        )}

        {loading && !briefing && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-2">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>Retrieving grounded Google Maps responder &amp; route data...</span>
          </div>
        )}

        {briefing && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed max-h-56 overflow-y-auto pr-1">
              {paragraphs.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>

            {briefing.places.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Google Maps Sources ({briefing.places.length})
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {briefing.places.map((place, idx) => (
                    <li key={`${place.uri}-${idx}`}>
                      <a
                        href={place.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 dark:hover:border-blue-500 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                            <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span className="truncate">{place.title}</span>
                          </div>
                          {place.snippets && place.snippets.length > 0 && (
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                              {place.snippets[0]}
                            </p>
                          )}
                        </div>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
