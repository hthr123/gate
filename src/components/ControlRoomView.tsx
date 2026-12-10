import { useCallback, useEffect, useState } from 'react';
import { CompanyControlRoomView } from './CompanyControlRoomView';
import { Loader2, RefreshCw, Radio } from 'lucide-react';

interface CompanyOption {
  id: number;
  name: string;
  role: string;
}

interface Props {
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

/** Roles that can see the company-wide Control Room: the three company-admin
 * roles (who already manage the company) plus 'dispatcher', a monitoring-only
 * role invited specifically for this screen and nothing else. Keep in sync
 * with CONTROL_ROOM_VIEWER_ROLES in src/db/operator-performance.ts - that's
 * the authoritative, server-side check; this is only which companies to
 * offer in the picker. */
const CONTROL_ROOM_VIEWER_ROLES = ['company_owner', 'system_admin', 'operations_manager', 'dispatcher'];

/**
 * Top-level "Control Room" destination: a live, company-wide view across
 * every site at once, available to company admins and to the dispatcher
 * role on its own (dispatcher gets nothing else - no Organisation/admin
 * pages, no site or team management, just this).
 */
export function ControlRoomView({ authFetch }: Props) {
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCompanies = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await authFetch('/api/organisations');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load organisations.');
      const rows = (Array.isArray(data.companies) ? data.companies as CompanyOption[] : [])
        .filter((company) => CONTROL_ROOM_VIEWER_ROLES.includes(company.role));
      setCompanies(rows);
      setSelectedCompanyId((current) => current && rows.some((row) => String(row.id) === current) ? current : String(rows[0]?.id ?? ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Control Room access.');
    } finally {
      setBusy(false);
    }
  }, [authFetch]);

  useEffect(() => { void loadCompanies(); }, [loadCompanies]);

  if (busy && companies.length === 0) {
    return (
      <section className="flex h-full items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading Control Room…</div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="flex h-full flex-col items-center justify-center gap-3 bg-slate-50 p-6 dark:bg-slate-950">
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        <button type="button" onClick={() => void loadCompanies()} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          <RefreshCw className="h-4 w-4" /> Try again
        </button>
      </section>
    );
  }

  if (companies.length === 0) {
    return (
      <section className="flex h-full flex-col items-center justify-center gap-2 bg-slate-50 p-6 text-center dark:bg-slate-950">
        <Radio className="h-8 w-8 text-slate-400" />
        <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">
          You don't have Control Room access for any company yet. This needs a company-admin or dispatcher role - ask your company owner to invite you from the Organisation page.
        </p>
      </section>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {companies.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Company:</span>
          {companies.map((company) => (
            <button
              key={company.id}
              type="button"
              onClick={() => setSelectedCompanyId(String(company.id))}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                selectedCompanyId === String(company.id)
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {company.name}
            </button>
          ))}
        </div>
      )}
      {selectedCompanyId && (
        <section className="flex-1 min-h-0 overflow-y-auto bg-slate-50 p-4 dark:bg-slate-950 sm:p-6">
          <div className="mx-auto max-w-5xl">
            <CompanyControlRoomView authFetch={authFetch} companyId={selectedCompanyId} />
          </div>
        </section>
      )}
    </div>
  );
}
