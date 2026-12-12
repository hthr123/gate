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
import type { Checkpoint, SiteConfig, SiteId, SiteMapsBriefing } from '../types';

const COMMON_ZONE_PRESETS = [
  'Main Entrance',
  'Perimeter Fence',
  'Loading Bay',
  'Parking Lot',
  'Warehouse Rear',
  'Guardroom',
];
import { SiteLocationPickerMap } from './SiteLocationPickerMap';

interface ManageSitesModalProps {
  isOpen: boolean;
  sites: SiteConfig[];
  checkpoints: Checkpoint[];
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
      patrolRoutes?: SiteConfig['patrolRoutes'];
    }
  ) => void | Promise<void>;
  onCreateSite: (payload: {
    name: string;
    address: string;
    timezoneLabel: string;
    latitude?: number;
    longitude?: number;
    zoneOptions: string[];
  }) => void;
  onAddCheckpoint: (
    siteId: SiteId,
    payload: { code: string; label: string; zone: string; intervalSec: number }
  ) => void | Promise<void>;
  onAddGuard: (
    siteId: SiteId,
    payload: { name: string; cardUid: string; post: string }
  ) => void | Promise<void>;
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
  checkpoints,
  activeSiteId,
  onClose,
  onUpdateSite,
  onCreateSite,
  onAddCheckpoint,
  onAddGuard,
  onVerifyAddressWithMaps,
}: ManageSitesModalProps) {
  const [mode, setMode] = useState<'edit' | 'add'>('edit');
  const [editingSiteId, setEditingSiteId] = useState<SiteId>(activeSiteId);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [timezoneLabel, setTimezoneLabel] = useState('UTC');
  const [latitudeText, setLatitudeText] = useState('');
  const [longitudeText, setLongitudeText] = useState('');
  const [routes, setRoutes] = useState<SiteConfig['patrolRoutes']>([]);
  const [zoneList, setZoneList] = useState<string[]>([]);
  const [newZoneText, setNewZoneText] = useState('');
  const [zonePreset, setZonePreset] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [newCpCode, setNewCpCode] = useState('');
  const [newCpLabel, setNewCpLabel] = useState('');
  const [newCpZone, setNewCpZone] = useState('');
  const [newCpMinutes, setNewCpMinutes] = useState('60');
  const [addingCheckpoint, setAddingCheckpoint] = useState(false);
  const [addCheckpointError, setAddCheckpointError] = useState('');
  const [newGuardName, setNewGuardName] = useState('');
  const [newGuardCardUid, setNewGuardCardUid] = useState('');
  const [newGuardPost, setNewGuardPost] = useState('');
  const [addingGuard, setAddingGuard] = useState(false);
  const [addGuardError, setAddGuardError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<SiteMapsBriefing | null>(null);

  const sitesRef = useRef(sites);
  sitesRef.current = sites;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setMode(sites.length === 0 ? 'add' : 'edit');
      setEditingSiteId(sites.some(site => site.id === activeSiteId) ? activeSiteId : sites[0]?.id ?? activeSiteId);
      setSavedNotice(null);
      setVerifyError(null);
      setVerifyResult(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, activeSiteId, sites.length]);

  useEffect(() => {
    if (!isOpen) return;
    setVerifyError(null);
    setVerifyResult(null);
    if (mode === 'add') {
      setRoutes([]);
      setName('');
      setAddress('');
      setTimezoneLabel(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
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
      setRoutes(target.patrolRoutes.map(route => ({ ...route, checkpointIds: [...(route.checkpointIds ?? [])] })));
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
    setNewCpCode('');
    setNewCpLabel('');
    setNewCpZone('');
    setNewCpMinutes('60');
    setAddCheckpointError('');
    setNewGuardName('');
    setNewGuardCardUid('');
    setNewGuardPost('');
    setAddGuardError('');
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

  const handleAddCheckpointSubmit = async () => {
    if (!newCpCode.trim() || !newCpLabel.trim() || !newCpZone) {
      setAddCheckpointError('Enter a code, a label, and pick a zone.');
      return;
    }
    const minutes = Number(newCpMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0) {
      setAddCheckpointError('Enter a valid patrol cadence in minutes.');
      return;
    }
    setAddingCheckpoint(true);
    setAddCheckpointError('');
    try {
      await onAddCheckpoint(editingSiteId, {
        code: newCpCode.trim(),
        label: newCpLabel.trim(),
        zone: newCpZone,
        intervalSec: Math.round(minutes * 60),
      });
      setNewCpCode('');
      setNewCpLabel('');
      setNewCpZone('');
      setNewCpMinutes('60');
    } catch (err) {
      setAddCheckpointError(
        err instanceof Error ? err.message : 'Unable to add checkpoint.'
      );
    } finally {
      setAddingCheckpoint(false);
    }
  };

  const handleAddGuardSubmit = async () => {
    if (!newGuardName.trim() || !newGuardCardUid.trim()) {
      setAddGuardError('Enter the guard\'s name and tap their card to capture its number.');
      return;
    }
    setAddingGuard(true);
    setAddGuardError('');
    try {
      await onAddGuard(editingSiteId, {
        name: newGuardName.trim(),
        cardUid: newGuardCardUid.trim(),
        post: newGuardPost,
      });
      setNewGuardName('');
      setNewGuardCardUid('');
      setNewGuardPost('');
    } catch (err) {
      setAddGuardError(
        err instanceof Error ? err.message : 'Unable to register guard.'
      );
    } finally {
      setAddingGuard(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !address.trim()) return;

    setSaveError('');
    setSavedNotice(null);
    const lat = parseOptionalCoord(latitudeText), lng = parseOptionalCoord(longitudeText);
    if ((latitudeText.trim() || longitudeText.trim()) && (lat === undefined || lng === undefined || Math.abs(lat) > 90 || Math.abs(lng) > 180)) {
      setSaveError('Enter both valid coordinates: latitude -90 to 90 and longitude -180 to 180.');
      return;
    }
    const payload = {
      name: name.trim(),
      address: address.trim(),
      timezoneLabel: timezoneLabel.trim() || 'UTC',
      latitude: parseOptionalCoord(latitudeText),
      longitude: parseOptionalCoord(longitudeText),
      zoneOptions:
        zoneList.length > 0 ? zoneList : ['Main Gate', 'Perimeter', 'Lobby'],
    };

    setSaving(true);
    try {
    if (mode === 'edit') {
      await onUpdateSite(editingSiteId, { ...payload, patrolRoutes: routes });
      setSavedNotice(`Updated "${payload.name}"`);
    } else {
      onCreateSite(payload);
      setSavedNotice(`Added "${payload.name}"`);
      onClose();
    }
    } catch (error) { setSaveError(error instanceof Error ? error.message : 'Unable to save site.'); }
    finally { setSaving(false); }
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

          <form onSubmit={handleSubmit} className="space-y-4"><fieldset disabled={saving} className="space-y-4">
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

            {mode === 'edit' && (
              <section className="space-y-3 rounded-xl border border-slate-300 p-3 dark:border-slate-700">
                <h3 className="text-sm font-semibold">Add a checkpoint</h3>
                <p className="text-xs text-slate-500">
                  Create a new patrol checkpoint for this facility. Pick its zone from the ones already defined above.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="w-24">
                    <label htmlFor="new-cp-code" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Code</label>
                    <input
                      id="new-cp-code"
                      type="text"
                      value={newCpCode}
                      onChange={(e) => setNewCpCode(e.target.value)}
                      placeholder="CP-05"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="flex-1 min-w-[140px]">
                    <label htmlFor="new-cp-label" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Label</label>
                    <input
                      id="new-cp-label"
                      type="text"
                      value={newCpLabel}
                      onChange={(e) => setNewCpLabel(e.target.value)}
                      placeholder="e.g., Rear Fence Gate"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="min-w-[150px]">
                    <label htmlFor="new-cp-zone" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Zone</label>
                    <select
                      id="new-cp-zone"
                      value={newCpZone}
                      onChange={(e) => setNewCpZone(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="">Select a zone...</option>
                      {zoneList.map((zone) => (
                        <option key={zone} value={zone}>{zone}</option>
                      ))}
                    </select>
                  </div>
                  <div className="w-24">
                    <label htmlFor="new-cp-minutes" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Cadence (min)</label>
                    <input
                      id="new-cp-minutes"
                      type="number"
                      min={1}
                      max={1440}
                      value={newCpMinutes}
                      onChange={(e) => setNewCpMinutes(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={addingCheckpoint || zoneList.length === 0}
                    onClick={() => void handleAddCheckpointSubmit()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{addingCheckpoint ? 'Adding…' : 'Add checkpoint'}</span>
                  </button>
                </div>
                {zoneList.length === 0 && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">Add a zone below first, then you can add a checkpoint in it.</p>
                )}
                {addCheckpointError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">{addCheckpointError}</p>
                )}
              </section>
            )}

            {mode === 'edit' && (
              <section className="space-y-3 rounded-xl border border-slate-300 p-3 dark:border-slate-700">
                <h3 className="text-sm font-semibold">Register a guard</h3>
                <p className="text-xs text-slate-500">
                  Register a guard by name and the number of the tap card they'll carry — no email or sign-in needed.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[140px]">
                    <label htmlFor="new-guard-name" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Name</label>
                    <input
                      id="new-guard-name"
                      type="text"
                      value={newGuardName}
                      onChange={(e) => setNewGuardName(e.target.value)}
                      placeholder="e.g., Thabo Nkosi"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="min-w-[150px]">
                    <label htmlFor="new-guard-card" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Card number</label>
                    <input
                      id="new-guard-card"
                      type="text"
                      value={newGuardCardUid}
                      onChange={(e) => setNewGuardCardUid(e.target.value)}
                      placeholder="Tap or type card UID"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="min-w-[150px]">
                    <label htmlFor="new-guard-post" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Post (optional)</label>
                    <select
                      id="new-guard-post"
                      value={newGuardPost}
                      onChange={(e) => setNewGuardPost(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="">Unassigned</option>
                      {zoneList.map((zone) => (
                        <option key={zone} value={zone}>{zone}</option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={addingGuard}
                    onClick={() => void handleAddGuardSubmit()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{addingGuard ? 'Registering…' : 'Register guard'}</span>
                  </button>
                </div>
                {addGuardError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">{addGuardError}</p>
                )}
              </section>
            )}

            {mode === 'edit' && <section className="space-y-3 rounded-xl border border-slate-300 p-3 dark:border-slate-700"><h3 className="text-sm font-semibold">Patrol route checkpoint assignments</h3><p className="text-xs text-slate-500">Select the required checkpoints for each existing route. Guards with that route will see these requirements on their shift roster.</p>{routes.length ? routes.map(route => <fieldset key={route.id} className="space-y-2 rounded-lg border p-3"><legend className="px-1 text-sm font-semibold">{route.name}</legend>{checkpoints.filter(c=>c.siteId===editingSiteId).map(c=><label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={(route.checkpointIds ?? []).includes(c.id)} onChange={e=>{ const checked=e.target.checked; setRoutes(prev=>prev.map(r=>r.id===route.id?{...r, checkpointIds:checked?[...new Set([...(r.checkpointIds??[]), c.id])]:(r.checkpointIds??[]).filter(id=>id!==c.id)}:r)); }}/>{c.label} · {c.zone}</label>)}{!checkpoints.some(c=>c.siteId===editingSiteId) && <p className="text-xs">No site checkpoints configured.</p>}</fieldset>) : <p className="text-xs">No patrol routes configured.</p>}</section>}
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
                <select id="site-tz-input" value={timezoneLabel} onChange={e => setTimezoneLabel(e.target.value)} className="w-full rounded-lg border bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm">
                  {[...new Set(['Africa/Harare', 'Africa/Johannesburg', 'Africa/Lusaka', 'Africa/Gaborone', 'Africa/Maputo', 'Africa/Nairobi', 'UTC', timezoneLabel, ...((Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['Europe/London', 'America/New_York', 'Asia/Dubai'])])].map(zone => <option key={zone} value={zone}>{zone === 'Africa/Harare' ? 'Zimbabwe — Harare (UTC+2)' : zone.replace(/_/g, ' ')}</option>)}
                </select>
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
                key={mode + ':' + editingSiteId}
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

            {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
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
                  {saving ? 'Saving…' : mode === 'edit' ? 'Save Location Changes' : 'Create Site'}
                </span>
              </button>
            </div>
          </fieldset></form>
        </div>
      </div>
    </div>
  );
}
