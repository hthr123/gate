import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Check,
  ExternalLink,
  Layers,
  MapPin,
  Navigation,
  Pencil,
  X,
} from 'lucide-react';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsSearchUrl,
  notifyMapsQuotaExceeded,
} from '../lib/googleMaps';
import type { SiteConfig } from '../types';
import { GoogleMapsApiBoundary } from './GoogleMapsProvider';
import { SiteLocationPickerMap } from './SiteLocationPickerMap';

const MAPS_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const MAP_CONTAINER_STYLE = { width: '100%', height: '100%' } as const;

interface SiteGoogleMapCardProps {
  site: SiteConfig;
  onSaveSiteLocation?: (updates: {
    latitude: number;
    longitude: number;
    address?: string;
  }) => void;
}

function SitePinMapView({
  site,
  latitude,
  longitude,
}: {
  site: SiteConfig;
  latitude: number;
  longitude: number;
}) {
  const map = useMap();
  const apiStatus = useApiLoadingStatus();
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');

  useEffect(() => {
    if (apiStatus === APILoadingStatus.AUTH_FAILURE) {
      notifyMapsQuotaExceeded();
    }
  }, [apiStatus]);

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat: latitude, lng: longitude });
  }, [map, latitude, longitude]);

  const centerPosition = useMemo(
    () => ({ lat: latitude, lng: longitude }),
    [latitude, longitude]
  );

  const handleToggleInfo = useCallback(() => {
    setInfoOpen((prev) => !prev);
  }, []);

  const handleCloseInfo = useCallback(() => {
    setInfoOpen(false);
  }, []);

  if (
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="flex h-[280px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 text-center text-xs text-amber-700 dark:text-amber-300">
        Unable to load Google Maps view. Check network connectivity or API quota.
      </div>
    );
  }

  return (
    <div className="relative w-full h-[280px] sm:h-[300px] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={MAPS_ATTRIBUTION_IDS}
        defaultCenter={centerPosition}
        defaultZoom={16}
        gestureHandling="greedy"
        mapTypeId={mapTypeId}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={true}
        style={MAP_CONTAINER_STYLE}
      >
        <AdvancedMarker
          ref={markerRef}
          position={centerPosition}
          title={site.name}
          onClick={handleToggleInfo}
        >
          <Pin
            background="#2563eb"
            borderColor="#1e40af"
            glyphColor="#ffffff"
          />
        </AdvancedMarker>

        {infoOpen && marker && (
          <InfoWindow
            anchor={marker}
            maxWidth={260}
            onCloseClick={handleCloseInfo}
          >
            <div className="p-1 text-slate-900 space-y-1">
              <p className="font-semibold text-xs leading-snug">{site.name}</p>
              <p className="text-[11px] text-slate-600 leading-snug">
                {site.address}
              </p>
              <p className="font-mono text-[10px] text-slate-500">
                {latitude.toFixed(6)}, {longitude.toFixed(6)}
              </p>
              <a
                href={buildGoogleMapsDirectionsUrl(latitude, longitude)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-medium text-blue-600 hover:underline"
              >
                <span>Open Directions</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>

      <button
        type="button"
        onClick={() =>
          setMapTypeId((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))
        }
        className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm hover:bg-white dark:hover:bg-slate-800"
      >
        <Layers className="h-3 w-3 text-blue-600 dark:text-blue-400" />
        <span>{mapTypeId === 'roadmap' ? 'Satellite View' : 'Road Map'}</span>
      </button>
    </div>
  );
}

export function SiteGoogleMapCard({
  site,
  onSaveSiteLocation,
}: SiteGoogleMapCardProps) {
  const hasSavedCoords =
    typeof site.latitude === 'number' &&
    Number.isFinite(site.latitude) &&
    typeof site.longitude === 'number' &&
    Number.isFinite(site.longitude);

  const [isEditingPin, setIsEditingPin] = useState(false);
  const [draftLoc, setDraftLoc] = useState<{
    latitude: number;
    longitude: number;
    address?: string;
  } | null>(null);

  useEffect(() => {
    setIsEditingPin(false);
    setDraftLoc(null);
  }, [site.id]);

  const effectiveLat = draftLoc?.latitude ?? site.latitude;
  const effectiveLng = draftLoc?.longitude ?? site.longitude;
  const hasEffectiveCoords =
    typeof effectiveLat === 'number' &&
    Number.isFinite(effectiveLat) &&
    typeof effectiveLng === 'number' &&
    Number.isFinite(effectiveLng);

  const externalMapsUrl = hasEffectiveCoords
    ? buildGoogleMapsDirectionsUrl(effectiveLat!, effectiveLng!)
    : buildGoogleMapsSearchUrl(`${site.name}, ${site.address}`);

  const handleApplyDraft = () => {
    if (!draftLoc || !onSaveSiteLocation) return;
    onSaveSiteLocation(draftLoc);
    setIsEditingPin(false);
    setDraftLoc(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
            {hasSavedCoords
              ? `Site Coordinates: ${site.latitude!.toFixed(5)}, ${site.longitude!.toFixed(5)}`
              : 'Site not yet pinned on Google Maps'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onSaveSiteLocation && (
            <>
              {isEditingPin || !hasSavedCoords ? (
                <>
                  {draftLoc && (
                    <button
                      type="button"
                      onClick={handleApplyDraft}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Save Site Pin</span>
                    </button>
                  )}
                  {isEditingPin && hasSavedCoords && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingPin(false);
                        setDraftLoc(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingPin(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Pencil className="h-3 w-3" />
                  <span>Adjust Pin</span>
                </button>
              )}
            </>
          )}

          <a
            href={externalMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
          >
            <Navigation className="h-3 w-3" />
            <span>Directions</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {!hasSavedCoords || isEditingPin ? (
        <SiteLocationPickerMap
          addressQuery={site.address}
          latitude={effectiveLat}
          longitude={effectiveLng}
          heightClassName="h-[260px]"
          onSelectLocation={(loc) => {
            setDraftLoc({
              latitude: loc.latitude,
              longitude: loc.longitude,
              address: loc.address,
            });
          }}
        />
      ) : (
        <GoogleMapsApiBoundary
          loadingFallback={
            <div className="flex h-[280px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400">
              Loading Google Maps site view...
            </div>
          }
        >
          <SitePinMapView
            site={site}
            latitude={site.latitude!}
            longitude={site.longitude!}
          />
        </GoogleMapsApiBoundary>
      )}
    </div>
  );
}
