import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Crosshair,
  Layers,
  Loader2,
  MapPin,
  Search,
} from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { isMapsQuotaError, notifyMapsQuotaExceeded } from '../lib/googleMaps';
import {
  GoogleMapsApiBoundary,
  useGoogleMapsConfig,
} from './GoogleMapsProvider';

const MAPS_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const MAP_CONTAINER_STYLE = { width: '100%', height: '100%' } as const;
const DEFAULT_WORLD_CENTER = { lat: 20, lng: 0 } as const;

interface PickedLocation {
  latitude: number;
  longitude: number;
  address?: string;
  placeName?: string;
}

interface SiteLocationPickerMapProps {
  addressQuery: string;
  latitude?: number;
  longitude?: number;
  heightClassName?: string;
  onSelectLocation: (loc: PickedLocation) => void;
}

function SiteLocationPickerInner({
  addressQuery,
  latitude,
  longitude,
  heightClassName = 'h-[250px]',
  onSelectLocation,
}: SiteLocationPickerMapProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const apiStatus = useApiLoadingStatus();
  const { authedFetch } = useGoogleMapsConfig();

  const [searchText, setSearchText] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [locatingAddress, setLocatingAddress] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  // Satellite ("hybrid" = satellite imagery + road/place labels) by default:
  // picking a site location is fundamentally a "what's actually there" task,
  // where aerial imagery (building footprints, fencing, parking, access
  // roads) is far more useful than a road map.
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('hybrid');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasCoords =
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude);

  const onSelectLocationRef = useRef(onSelectLocation);
  onSelectLocationRef.current = onSelectLocation;

  const markerPosition = useMemo(
    () => (hasCoords ? { lat: latitude!, lng: longitude! } : null),
    [hasCoords, latitude, longitude]
  );

  const defaultCenter = useMemo(
    () => markerPosition ?? DEFAULT_WORLD_CENTER,
    [markerPosition]
  );

  const {
    suggestions,
    isLoading: isSearchingSuggestions,
    resetSession,
  } = useAutocompleteSuggestions(searchText);

  useEffect(() => {
    if (apiStatus === APILoadingStatus.AUTH_FAILURE) {
      notifyMapsQuotaExceeded();
    }
  }, [apiStatus]);

  // Recenter map cleanly when site coordinates change externally (e.g. switching sites)
  useEffect(() => {
    if (!map || !hasCoords) return;
    map.panTo({ lat: latitude!, lng: longitude! });
    const currentZoom = map.getZoom() ?? 2;
    if (currentZoom < 18) {
      // Zoom in close enough for a genuinely useful aerial view of the site
      // (building footprint, fencing, access roads) rather than a wide shot.
      map.setZoom(19);
    }
    // 45-degree oblique aerial imagery (where Google has it for the area)
    // only renders once the map is tilted - this requests it; Google silently
    // falls back to the flat top-down view wherever oblique imagery isn't
    // available for that location.
    map.setTilt(45);
  }, [map, hasCoords, latitude, longitude]);

  const reverseGeocodeCoords = useCallback(
    async (lat: number, lng: number): Promise<string | undefined> => {
      try {
        const res = await authedFetch('/api/maps/reverse-geocode', {
          method: 'POST',
          body: JSON.stringify({ latitude: lat, longitude: lng }),
        });
        const data = (await res.json()) as { formattedAddress?: string };
        return data.formattedAddress?.trim() || undefined;
      } catch (err) {
        if (isMapsQuotaError(err)) {
          notifyMapsQuotaExceeded();
        }
        return undefined;
      }
    },
    [authedFetch]
  );

  const handleSelectSuggestion = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    const prediction = suggestion.placePrediction;
    if (!prediction) return;

    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
      });

      const loc = place.location;
      if (!loc) {
        setErrorMessage('Selected place does not include coordinates.');
        return;
      }

      const lat = Number(loc.lat().toFixed(6));
      const lng = Number(loc.lng().toFixed(6));

      if (map) {
        if (place.viewport) {
          map.fitBounds(place.viewport);
        } else {
          map.panTo({ lat, lng });
          map.setZoom(16);
        }
      }

      const formattedAddress = place.formattedAddress ?? prediction.text.text;
      setSearchText(formattedAddress);
      setShowDropdown(false);
      resetSession();

      onSelectLocation({
        latitude: lat,
        longitude: lng,
        address: formattedAddress,
        placeName: place.displayName ?? undefined,
      });
      setStatusMessage(`Pinned ${formattedAddress}`);
    } catch (err) {
      if (isMapsQuotaError(err)) {
        notifyMapsQuotaExceeded();
      }
      setErrorMessage('Unable to load selected place coordinates.');
    }
  };

  const handleLocateTypedAddress = async () => {
    const query = (searchText.trim() || addressQuery.trim());
    if (!query) {
      setErrorMessage('Enter a street address or place name first.');
      return;
    }

    setLocatingAddress(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setShowDropdown(false);

    try {
      // Primary: Server-side Geocoding v4 REST proxy (avoids CORS CF1)
      let located = false;
      try {
        const res = await authedFetch('/api/maps/geocode', {
          method: 'POST',
          body: JSON.stringify({ address: query }),
        });
        const data = (await res.json()) as {
          results?: Array<{
            formattedAddress: string;
            latitude: number;
            longitude: number;
          }>;
        };
        const first = data.results?.[0];
        if (first) {
          const lat = Number(first.latitude.toFixed(6));
          const lng = Number(first.longitude.toFixed(6));
          map?.panTo({ lat, lng });
          map?.setZoom(16);
          onSelectLocation({
            latitude: lat,
            longitude: lng,
            address: first.formattedAddress,
          });
          setStatusMessage(`Located ${first.formattedAddress}`);
          located = true;
        }
      } catch (err) {
        if (isMapsQuotaError(err)) {
          notifyMapsQuotaExceeded();
          throw err;
        }
        // Fall through to Places Text Search if Geocoding REST endpoint is restricted
      }

      // Secondary fallback: Places API (New) Place.searchByText
      if (!located && placesLib) {
        const { places } = await placesLib.Place.searchByText({
          textQuery: query,
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
          maxResultCount: 1,
        });
        const match = places?.[0];
        if (match?.location) {
          const lat = Number(match.location.lat().toFixed(6));
          const lng = Number(match.location.lng().toFixed(6));
          if (map) {
            if (match.viewport) {
              map.fitBounds(match.viewport);
            } else {
              map.panTo({ lat, lng });
              map.setZoom(16);
            }
          }
          onSelectLocation({
            latitude: lat,
            longitude: lng,
            address: match.formattedAddress ?? query,
            placeName: match.displayName ?? undefined,
          });
          setStatusMessage(`Located ${match.formattedAddress ?? query}`);
          located = true;
        }
      }

      if (!located) {
        setErrorMessage(
          'Address not found on Google Maps. Try adding the city/country or click directly on the map.'
        );
      }
    } catch (err) {
      if (isMapsQuotaError(err)) {
        notifyMapsQuotaExceeded();
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to locate address on Google Maps.'
      );
    } finally {
      setLocatingAddress(false);
    }
  };

  const handleUseDeviceGps = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setErrorMessage('Browser GPS geolocation is not supported on this device.');
      return;
    }

    setLocatingGps(true);
    setErrorMessage(null);
    setStatusMessage(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        map?.panTo({ lat, lng });
        map?.setZoom(17);

        const resolvedAddress = await reverseGeocodeCoords(lat, lng);
        onSelectLocation({
          latitude: lat,
          longitude: lng,
          address: resolvedAddress,
        });
        setStatusMessage(
          resolvedAddress
            ? `GPS pinned: ${resolvedAddress}`
            : `GPS pinned (${lat}, ${lng})`
        );
        setLocatingGps(false);
      },
      () => {
        setLocatingGps(false);
        setErrorMessage(
          'Location permission denied or unavailable. Check browser permissions.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleMapClickOrDrag = useCallback(
    async (lat: number, lng: number) => {
      const cleanLat = Number(lat.toFixed(6));
      const cleanLng = Number(lng.toFixed(6));
      setErrorMessage(null);
      const resolvedAddress = await reverseGeocodeCoords(cleanLat, cleanLng);
      onSelectLocationRef.current({
        latitude: cleanLat,
        longitude: cleanLng,
        address: resolvedAddress,
      });
      setStatusMessage(
        resolvedAddress
          ? `Pin updated: ${resolvedAddress}`
          : `Pin set at ${cleanLat}, ${cleanLng}`
      );
    },
    [reverseGeocodeCoords]
  );

  const handleMapClick = useCallback(
    (event: MapMouseEvent) => {
      const latLng = event.detail.latLng;
      if (!latLng) return;
      void handleMapClickOrDrag(latLng.lat, latLng.lng);
    },
    [handleMapClickOrDrag]
  );

  const handleMarkerDragEnd = useCallback(
    (ev: google.maps.MapMouseEvent) => {
      const pos = ev.latLng;
      if (pos) {
        void handleMapClickOrDrag(pos.lat(), pos.lng());
      }
    },
    [handleMapClickOrDrag]
  );

  return (
    <div className="space-y-2.5">
      {/* Search & Quick Locate Toolbar */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={searchText}
            onFocus={() => setShowDropdown(true)}
            onChange={(e) => {
              setSearchText(e.target.value);
              setShowDropdown(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleLocateTypedAddress();
              }
            }}
            placeholder="Search Google Maps place or street address..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-8 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
          {isSearchingSuggestions && (
            <Loader2 className="absolute right-2.5 top-2 h-3.5 w-3.5 animate-spin text-slate-400" />
          )}

          {showDropdown && suggestions.length > 0 && (
            <ul className="absolute left-0 right-0 top-full mt-1 z-30 max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
              {suggestions.map((suggestion, idx) => {
                const prediction = suggestion.placePrediction;
                if (!prediction) return null;
                return (
                  <li key={prediction.placeId || idx}>
                    <button
                      type="button"
                      onClick={() => void handleSelectSuggestion(suggestion)}
                      className="w-full flex items-start gap-2 px-3 py-2 text-left text-xs text-slate-800 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                    >
                      <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{prediction.text.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleLocateTypedAddress()}
            disabled={locatingAddress}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {locatingAddress ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MapPin className="h-3.5 w-3.5" />
            )}
            <span>Locate Address</span>
          </button>

          <button
            type="button"
            onClick={handleUseDeviceGps}
            disabled={locatingGps}
            title="Use current device GPS location"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {locatingGps ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Crosshair className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            )}
            <span>My GPS</span>
          </button>
        </div>
      </div>

      {/* Explicit-height Google Map Container (CF2 compliance) */}
      <div
        className={`relative w-full ${heightClassName} rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950`}
      >
        {apiStatus === APILoadingStatus.FAILED ||
        apiStatus === APILoadingStatus.AUTH_FAILURE ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-amber-700 dark:text-amber-300">
            Unable to load Google Maps tiles right now. Check network connectivity or API quota.
          </div>
        ) : (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={MAPS_ATTRIBUTION_IDS}
            defaultCenter={defaultCenter}
            defaultZoom={hasCoords ? 19 : 2}
            defaultTilt={hasCoords ? 45 : 0}
            gestureHandling="greedy"
            mapTypeId={mapTypeId}
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={false}
            // Lets the user orbit the 4 compass headings of 45-degree aerial
            // imagery when Google has it for this area; harmless elsewhere.
            rotateControl={mapTypeId === 'hybrid'}
            onClick={handleMapClick}
            style={MAP_CONTAINER_STYLE}
          >
            {markerPosition && (
              <AdvancedMarker
                position={markerPosition}
                draggable
                title="Drag to refine facility entrance pin"
                onDragEnd={handleMarkerDragEnd}
              >
                <Pin
                  background="#2563eb"
                  borderColor="#1d4ed8"
                  glyphColor="#ffffff"
                />
              </AdvancedMarker>
            )}
          </GoogleMap>
        )}

        {/* Map Type Switcher */}
        <button
          type="button"
          onClick={() =>
            setMapTypeId((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))
          }
          className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm hover:bg-white dark:hover:bg-slate-800"
        >
          <Layers className="h-3 w-3 text-blue-600 dark:text-blue-400" />
          <span>{mapTypeId === 'roadmap' ? 'Satellite' : 'Map'}</span>
        </button>

        {!hasCoords && (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex justify-center">
            <span className="px-3 py-1 rounded-md text-[11px] font-medium bg-slate-950/80 text-white backdrop-blur-xs">
              Search a location, tap Locate Address, or click on the map to drop the site pin
            </span>
          </div>
        )}
      </div>

      {statusMessage && (
        <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p className="text-[11px] text-red-600 dark:text-red-400">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

export function SiteLocationPickerMap(props: SiteLocationPickerMapProps) {
  return (
    <div className="space-y-2"><GoogleMapsApiBoundary
      loadingFallback={
        <div
          className={`flex items-center justify-center ${
            props.heightClassName ?? 'h-[250px]'
          } rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 text-center text-xs text-slate-500 dark:text-slate-400`}
        >
          Preparing interactive Google Maps locator…
        </div>
      }
      fallback={
        <div
          className={`flex items-center justify-center ${
            props.heightClassName ?? 'h-[250px]'
          } rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 text-center text-xs text-slate-500 dark:text-slate-400`}
        >
          Google Maps is not configured. Enter coordinates manually or open Google Maps using the link below.
        </div>
      }
    >
      <SiteLocationPickerInner {...props} />
    </GoogleMapsApiBoundary><a className="text-xs text-blue-600 underline" target="_blank" rel="noopener noreferrer" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(props.latitude !== undefined && props.longitude !== undefined ? props.latitude + ',' + props.longitude : props.addressQuery || 'Zimbabwe')}>Open location in Google Maps</a></div>
  );
}
