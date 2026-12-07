import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Loader2,
  MapPin,
  Plus,
  Save,
  SearchCheck,
  X,
} from 'lucide-react';

const COMMON_ZONE_PRESETS = [
  'Main Entrance',
  'Perimeter Fence',
  'Loading Bay',
  'Parking Lot',
  'Warehouse Rear',
  'Guardroom',
];
import type { SiteConfig, SiteId, SiteMapsBriefing } from '../types';
import { SiteLocationPickerMap } from './SiteLocationPickerMap';

interface ManageSitesModalProps {
  isOpen: boolean;
  sites: SiteConfig[];
  activeSiteId: SiteId;
  onClose: () => void;
  onUpdateSite: (
    siteId: SiteId,
    updates: {
      name: string;
      address: string;
      timezoneLabel: string;
      latitude?: number;
      longitude?: number;
      zoneOptions: string[];
    }
  ) => void;
  onCreateSite: (payload: {
    name: string;
    address: string;
    timezoneLabel: string;
    latitude?: number;
    longitude?: number;
    zoneOptions: string[];
  }) => void;
  onVerifyAddressWithMaps: (payload: {
    siteName: string;
    address: string;
    latitude?: number;
    longitude?: number;
  }) => Promise<SiteMapsBriefing>;
}

export function ManageSitesModal({
  isOpen,
  sites,
  activeSiteId,
  onClose,
  onUpdateSite,
  onCreateSite,
  onVerifyAddressWithMaps,
}: ManageSitesModalProps) {
  const [mode, setMode] = useState<'edit' | 'add'>('edit');
  const [editingSiteId, setEditingSiteId] = useState<SiteId>(activeSiteId);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [timezoneLabel, setTimezoneLabel] = useState('UTC');
  const [latitudeText, setLatitudeText] = useState('');
  const [longitudeText, setLongitudeText] = useState('');
  const [zoneList, setZoneList] = useState<string[]>([]);
  const [newZoneText, setNewZoneText] = useState('');
  const [zonePreset, setZonePreset] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<SiteMapsBriefing | null>(null);

  const sitesRef = useRef(sites);
  sitesRef.current = sites;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setMode('edit');
      setEditingSiteId(activeSiteId);
      setSavedNotice(null);
      setVerifyError(null);
      setVerifyResult(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, activeSiteId]);

  useEffect(() => {
    if (!isOpen) return;
    setVerifyError(null);
    setVerifyResult(null);
    if (mode === 'add') {
      setName('');
      setAddress('');
      setTimezoneLabel('PST (UTC-8)');
      setLatitudeText('');
      setLongitudeText('');
      setZoneList(['Main Entrance', 'Perimeter Fence', 'Loading Bay', 'Parking Lot']);
      setNewZoneText('');
      setZonePreset('');
      return;
    }
    const list = sitesRef.current;
    const target = list.find((s) => s.id === editingSiteId) ?? list[0];
    if (target) {
      setName(target.name);
      setAddress(target.address);
      setTimezoneLabel(target.timezoneLabel);
      setLatitudeText(
        typeof target.latitude === 'number' ? String(target.latitude) : ''
      );
      setLongitudeText(
        typeof target.longitude === 'number' ? String(target.longitude) : ''
      );
      setZoneList(target.zoneOptions);
      setNewZoneText('');
      setZonePreset('');
    }
  }, [isOpen, mode, editingSiteId]);

  if (!isOpen) return null;

  const addZone = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setZoneList((prev) =>
      prev.some((z) => z.toLowerCase() === trimmed.toLowerCase())
        ? prev
        : [...prev, trimmed]
    );
    setNewZoneText('');
    setZonePreset('');
  };

  const removeZone = (zone: string) => {
    setZoneList((prev) => prev.filter((z) => z !== zone));
  };

  const parseOptionalCoord = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : undefined;
  };

  const handleVerifyMaps = async () => {
    if (!address.trim()) {
      setVerifyError('Enter a street address or city first.');
      return;
    }
    setVerifying(true);
    setVerifyError(null);
    try {
      const result = await onVerifyAddressWithMaps({
        siteName: name.trim() || 'Monitored Facility',
        address: address.trim(),
        latitude: parseOptionalCoord(latitudeText),
        longitude: parseOptionalCoord(longitudeText),
      });
      setVerifyResult(result);
    } catch (err) {
      setVerifyError(
        err instanceof Error
          ? err.message
          : 'Unable to verify location on Google Maps.'
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !address.trim()) return;

    const payload = {
      name: name.trim(),
      address: address.trim(),
      timezoneLabel: timezoneLabel.trim() || 'UTC',
      latitude: parseOptionalCoord(latitudeText),
      longitude: parseOptionalCoord(longitudeText),
      zoneOptions:
        zoneList.length > 0 ? zoneList : ['Main Gate', 'Perimeter', 'Lobby'],
    };

    if (mode === 'edit') {
      onUpdateSite(editingSiteId, payload);
      setSavedNotice(`Updated "${payload.name}"`);
    } else {
      onCreateSite(payload);
      setSavedNotice(`Added "${payload.name}"`);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-sites-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="manage-sites-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Manage Site Locations
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Edit facility addresses and zones, or add a new monitored site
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

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Mode Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('edit');
                setSavedNotice(null);
              }}
              className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
                mode === 'edit'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Edit Existing Site
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('add');
                setSavedNotice(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
                mode === 'add'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add New Site</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'edit' && (
              <div>
                <label
                  htmlFor="edit-site-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Select Facility to Edit
                </label>
                <select
                  id="edit-site-select"
                  value={editingSiteId}
                  onChange={(e) => {
                    setEditingSiteId(e.target.value);
                    setSavedNotice(null);
                  }}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="site-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Facility Name
              </label>
              <input
                id="site-name-input"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Downtown Depot"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="site-address-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Street Address / Location
                </label>
                <div className="relative">
                  <input
                    id="site-address-input"
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g., 250 Industrial Way, Kampala"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-3 pr-8 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                  <MapPin className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-slate-400" />
                </div>
              </div>

              <div>
                <label
                  htmlFor="site-tz-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Timezone
                </label>
                <input
                  id="site-tz-input"
                  type="text"
                  value={timezoneLabel}
                  onChange={(e) => setTimezoneLabel(e.target.value)}
                  placeholder="EAT (UTC+3)"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Interactive Google Maps Pin & Address Locator */}
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Google Maps Site Pin
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Search, use GPS, or click map to place pin
                </span>
              </div>

              <SiteLocationPickerMap
                addressQuery={address}
                latitude={parseOptionalCoord(latitudeText)}
                longitude={parseOptionalCoord(longitudeText)}
                heightClassName="h-[220px]"
                onSelectLocation={(loc) => {
                  setLatitudeText(String(loc.latitude));
                  setLongitudeText(String(loc.longitude));
                  if (loc.address) {
                    setAddress(loc.address);
                  }
                  if (mode === 'add' && !name.trim() && loc.placeName) {
                    setName(loc.placeName);
                  }
                }}
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="site-lat-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Latitude
                  </label>
                  <input
                    id="site-lat-input"
                    type="text"
                    inputMode="decimal"
                    value={latitudeText}
                    onChange={(e) => setLatitudeText(e.target.value)}
                    placeholder="e.g., 0.347596"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="site-lng-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Longitude
                  </label>
                  <input
                    id="site-lng-input"
                    type="text"
                    inputMode="decimal"
                    value={longitudeText}
                    onChange={(e) => setLongitudeText(e.target.value)}
                    placeholder="e.g., 32.582520"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleVerifyMaps}
                disabled={verifying}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {verifying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <SearchCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                )}
                <span>Verify Location with Google Maps</span>
              </button>
            </div>

            {verifyError && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {verifyError}
              </p>
            )}

            {verifyResult && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line max-h-36 overflow-y-auto">
                  {verifyResult.summary.replace(/\*\*/g, '')}
                </p>
                {verifyResult.places.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Google Maps References
                    </p>
                    <ul className="space-y-1">
                      {verifyResult.places.map((p, idx) => (
                        <li key={`${p.uri}-${idx}`}>
                          <a
                            href={p.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span>{p.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Monitored Zones
              </label>

              <div className="flex flex-wrap gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 min-h-14">
                {zoneList.map((zone) => (
                  <span
                    key={zone}
                    className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-full pl-3 pr-1.5 py-1 text-xs text-slate-800 dark:text-slate-100"
                  >
                    {zone}
                    <button
                      type="button"
                      onClick={() => removeZone(zone)}
                      aria-label={`Remove ${zone} zone`}
                      className="p-0.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                {zoneList.length === 0 && (
                  <span className="text-xs text-slate-400 dark:text-slate-500 py-1">
                    No zones yet — add one below.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={zonePreset}
                  onChange={(e) => {
                    setZonePreset(e.target.value);
                    if (e.target.value) addZone(e.target.value);
                  }}
                  className="flex-1 min-w-[160px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Quick add a common zone...</option>
                  {COMMON_ZONE_PRESETS.filter(
                    (preset) => !zoneList.includes(preset)
                  ).map((preset) => (
                    <option key={preset} value={preset}>
                      {preset}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newZoneText}
                  onChange={(e) => setNewZoneText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addZone(newZoneText);
                    }
                  }}
                  placeholder="Or type a custom zone name"
                  className="flex-[2] min-w-[200px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => addZone(newZoneText)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add zone</span>
                </button>
              </div>
            </div>

            {savedNotice && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {savedNotice}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Done
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                {mode === 'edit' ? (
                  <Save className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>
                  {mode === 'edit' ? 'Save Location Changes' : 'Create Site'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
