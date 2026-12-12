import { useCallback, useEffect, useMemo, useState } from 'react';
import { GatehouseView } from './GatehouseView';
import { usePresenceHeartbeat } from '../hooks/usePresenceHeartbeat';
import type { SiteConfig, VisitorRecord } from '../types';

export interface AssignedGatehouseSite {
  companyId: number;
  sitePk: number;
  siteId: string;
  name: string;
  address: string;
  timezoneLabel: string;
  role: 'gatehouse_operator' | 'site_supervisor' | 'guard';
}
interface Props {
  assignedSite: AssignedGatehouseSite;
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
  onSignOut?: () => void;
  onSwitchSite?: () => void;
}
export function AssignedGatehousePortal({ assignedSite, authedFetch, onSignOut, onSwitchSite }: Props) {
  const [visitors, setVisitors] = useState<VisitorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const base = '/api/ops/organisations/' + assignedSite.companyId + '/sites/' + assignedSite.sitePk;
  usePresenceHeartbeat(authedFetch, base);
  const site = useMemo<SiteConfig>(() => ({
    id: assignedSite.siteId,
    name: assignedSite.name,
    address: assignedSite.address,
    timezoneLabel: assignedSite.timezoneLabel,
    buildings: [],
    gates: [],
    patrolRoutes: [],
    zoneOptions: [],
  }), [assignedSite]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void authedFetch(base + '/gatehouse', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Unable to load the assigned gatehouse.');
        const data = await response.json() as { visitors?: VisitorRecord[] };
        if (!controller.signal.aborted) setVisitors(data.visitors ?? []);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load gatehouse.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [authedFetch, base]);

  const checkIn = useCallback(async (visitor: Omit<VisitorRecord, 'id' | 'checkedInAt' | 'status'>) => {
    const response = await authedFetch(base + '/visitors/check-in', {
      method: 'POST',
      body: JSON.stringify({ visitor }),
    });
    const data = await response.json() as { visitor?: VisitorRecord; error?: string };
    if (!response.ok || !data.visitor) throw new Error(data.error || 'Unable to confirm visitor check-in.');
    const created = data.visitor;
    setVisitors(current => [created, ...current.filter(record => record.id !== created.id)]);
  }, [authedFetch, base]);

  const checkOut = useCallback(async (visitorId: string) => {
    const response = await authedFetch(base + '/visitors/' + encodeURIComponent(visitorId) + '/check-out', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error || 'Unable to confirm visitor check-out.');
    }
    setVisitors(current => current.filter(record => record.id !== visitorId));
  }, [authedFetch, base]);

  if (loading) return <div className="p-8 text-sm text-slate-500">Loading assigned gatehouse…</div>;
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-3 sm:p-6">
      <header className="mx-auto mb-5 flex max-w-5xl items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">Watchpost · Gatehouse</p>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{assignedSite.name}</h1>
          <p className="text-sm text-slate-500">{assignedSite.address}</p>
        </div>
        <div className="flex items-center gap-2"><span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">Gatehouse access</span>{onSwitchSite && <button type="button" onClick={onSwitchSite} className="rounded-lg border px-3 py-2 text-sm">Switch site</button>}{onSignOut && <button type="button" onClick={onSignOut} className="rounded-lg border px-3 py-2 text-sm">Sign out</button>}</div>
      </header>
      {error && <div role="alert" className="mx-auto mb-4 max-w-5xl rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      <div className="mx-auto max-w-5xl">
        <GatehouseView
          site={site}
          visitors={visitors}
          onAddVisitor={checkIn}
          onCheckOutVisitor={checkOut}
          authedFetch={authedFetch}
          vehicleLookupUrl={base + '/vehicles'}
          vehicleMovementUrl={base + '/vehicle-movements'}
        />
      </div>
    </div>
  );
}
