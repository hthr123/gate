import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { CompanyControlRoomView } from './CompanyControlRoomView';
import { Building2, Copy, Loader2, Plus, RefreshCw } from 'lucide-react';
import type { SiteConfig } from '../types';

interface CompanyOption {
  id: number;
  name: string;
  legalName?: string | null;
  registrationNumber?: string | null;
  defaultCurrency: string;
  role: string;
}
interface CompanySiteOption {
  sitePk: number;
  siteId: string;
  name: string;
  address: string;
  clientId: number | null;
  clientName: string | null;
}
interface ClientOption {
  id: number;
  companyId: number;
  name: string;
  legalName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
}
interface SiteAssignmentOption {
  id: number;
  sitePk: number;
  siteId: string;
  siteName: string;
  userUid: string;
  email: string;
  displayName?: string | null;
  role: 'site_supervisor' | 'guard' | 'gatehouse_operator';
  status: string;
  assignedAt: string;
}
interface CompanyMemberOption { id:number; userUid:string; email:string; displayName?:string|null; role:string; status:string; createdAt:string; }
interface CompanyInviteOption { id:number; email:string; displayName?:string|null; role:string; status:'pending'|'accepted'|'revoked'; invitedAt:string; acceptedAt?:string|null; }
interface CompanyMembershipEventOption { id:number; membershipId:number|null; action:'assigned'|'revoked'; actorUid?:string|null; targetUid?:string|null; role:string; occurredAt:string; }
interface SiteAssignmentEventOption {
  id: number;
  assignmentId: number;
  siteId: string;
  siteName: string;
  action: 'assigned' | 'revoked';
  actorUid?: string | null;
  targetUid?: string | null;
  role: 'site_supervisor' | 'guard';
  occurredAt: string;
}
interface OrganisationViewProps {
  sites: SiteConfig[];
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';

function canManageMemberRole(actorRole: string, targetRole: string) {
  if (targetRole === 'company_owner') return false;
  if (actorRole === 'company_owner') return true;
  if (actorRole === 'system_admin') return ['operations_manager','area_manager','hr_officer','finance_officer','dispatcher'].includes(targetRole);
  if (actorRole === 'operations_manager') return ['area_manager','hr_officer','finance_officer','dispatcher'].includes(targetRole);
  return false;
}

const CURRENCY_OPTIONS = [
  { code: 'USD', label: 'US Dollar' },
  { code: 'ZWG', label: 'Zimbabwe Gold (ZiG)' },
  { code: 'ZAR', label: 'South African Rand' },
  { code: 'BWP', label: 'Botswana Pula' },
  { code: 'GBP', label: 'Pound Sterling' },
  { code: 'EUR', label: 'Euro' },
];

export function OrganisationView({ sites, authFetch }: OrganisationViewProps) {
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [companySites, setCompanySites] = useState<CompanySiteOption[]>([]);
  const [siteAssignments, setSiteAssignments] = useState<SiteAssignmentOption[]>([]);
  const [siteAssignmentEvents, setSiteAssignmentEvents] = useState<SiteAssignmentEventOption[]>([]);
  const [companyMembers, setCompanyMembers] = useState<CompanyMemberOption[]>([]);
  const [companyMembershipEvents, setCompanyMembershipEvents] = useState<CompanyMembershipEventOption[]>([]);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberDisplayName, setMemberDisplayName] = useState('');
  const [memberRole, setMemberRole] = useState('area_manager');
  const [companyInvites, setCompanyInvites] = useState<CompanyInviteOption[]>([]);
  const [assignmentEmail, setAssignmentEmail] = useState('');
  const [assignmentSitePk, setAssignmentSitePk] = useState('');
  const [assignmentRole, setAssignmentRole] = useState<'site_supervisor' | 'guard' | 'gatehouse_operator'>('guard');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [companyLegalName, setCompanyLegalName] = useState('');
  const [companyRegistrationNumber, setCompanyRegistrationNumber] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [supportedCurrencies, setSupportedCurrencies] = useState<string[]>(['USD']);
  const [companyCurrencies, setCompanyCurrencies] = useState<string[]>(['USD']);
  const [companyDefaultCurrency, setCompanyDefaultCurrency] = useState('USD');
  const [clientName, setClientName] = useState('');
  const [clientLegalName, setClientLegalName] = useState('');
  const [clientContactEmail, setClientContactEmail] = useState('');
  const [clientContactPhone, setClientContactPhone] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedSiteId, setSelectedSiteId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteLinkCopied, setInviteLinkCopied] = useState(false);

  const selectedCompany = useMemo(
    () => companies.find((company) => String(company.id) === selectedCompanyId),
    [companies, selectedCompanyId]
  );

  const canAdministerCompany = !!selectedCompany &&
    ['company_owner', 'system_admin', 'operations_manager'].includes(selectedCompany.role);

  const loadCompanies = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await authFetch('/api/organisations');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load organisations.');
      const rows = Array.isArray(data.companies) ? data.companies as CompanyOption[] : [];
      setCompanies(rows);
      setSelectedCompanyId((current) => current && rows.some((row) => String(row.id) === current) ? current : String(rows[0]?.id ?? ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load organisations.');
    } finally {
      setBusy(false);
    }
  }, [authFetch]);

  useEffect(() => { void loadCompanies(); }, [loadCompanies]);

  const loadClients = useCallback(async () => {
    if (!selectedCompanyId) { setClients([]); return; }
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/clients`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load clients.');
      setClients(Array.isArray(data.clients) ? data.clients as ClientOption[] : []);
    } catch (err) {
      setClients([]);
      setError(err instanceof Error ? err.message : 'Unable to load clients.');
    }
  }, [authFetch, selectedCompanyId]);

  useEffect(() => { void loadClients(); }, [loadClients]);

  const loadCompanySites = useCallback(async () => {
    if (!selectedCompanyId) { setCompanySites([]); return; }
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/sites`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load company sites.');
      setCompanySites(Array.isArray(data.sites) ? data.sites as CompanySiteOption[] : []);
    } catch (err) {
      setCompanySites([]);
      setError(err instanceof Error ? err.message : 'Unable to load company sites.');
    }
  }, [authFetch, selectedCompanyId]);

  useEffect(() => { void loadCompanySites(); }, [loadCompanySites]);
  const loadSiteAssignments = useCallback(async () => {
    if (!selectedCompanyId || !canAdministerCompany) { setSiteAssignments([]); return; }
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/site-assignments`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load site assignments.');
      setSiteAssignments(Array.isArray(data.assignments) ? data.assignments as SiteAssignmentOption[] : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load site assignments.');
    }
  }, [authFetch, selectedCompanyId, canAdministerCompany]);

  useEffect(() => { void loadSiteAssignments(); }, [loadSiteAssignments]);
  const loadSiteAssignmentEvents = useCallback(async () => {
    if (!selectedCompanyId || !canAdministerCompany) { setSiteAssignmentEvents([]); return; }
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/site-assignment-events`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load assignment history.');
      setSiteAssignmentEvents(Array.isArray(data.events) ? data.events as SiteAssignmentEventOption[] : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assignment history.');
    }
  }, [authFetch, selectedCompanyId, canAdministerCompany]);

  useEffect(() => { void loadSiteAssignmentEvents(); }, [loadSiteAssignmentEvents]);

  const loadCompanyMembers = useCallback(async () => {
    if (!selectedCompanyId || !canAdministerCompany) { setCompanyMembers([]); setCompanyMembershipEvents([]); setCompanyInvites([]); return; }
    try {
      const [membersResponse, eventsResponse, invitesResponse] = await Promise.all([
        authFetch(`/api/organisations/${selectedCompanyId}/members`),
        authFetch(`/api/organisations/${selectedCompanyId}/membership-events`),
        authFetch(`/api/organisations/${selectedCompanyId}/invites`),
      ]);
      const [membersData, eventsData, invitesData] = await Promise.all([
        membersResponse.json(), eventsResponse.json(), invitesResponse.json(),
      ]);
      if (!membersResponse.ok) throw new Error(membersData.error || 'Unable to load company team.');
      if (!eventsResponse.ok) throw new Error(eventsData.error || 'Unable to load membership history.');
      if (!invitesResponse.ok) throw new Error(invitesData.error || 'Unable to load pending invites.');
      setCompanyMembers(Array.isArray(membersData.members) ? membersData.members : []);
      setCompanyMembershipEvents(Array.isArray(eventsData.events) ? eventsData.events : []);
      setCompanyInvites(Array.isArray(invitesData.invites) ? invitesData.invites : []);
    } catch (err) {
      setCompanyMembers([]); setCompanyMembershipEvents([]); setCompanyInvites([]);
      setError(err instanceof Error ? err.message : 'Unable to load company team.');
    }
  }, [authFetch, selectedCompanyId, canAdministerCompany]);

  useEffect(() => { void loadCompanyMembers(); }, [loadCompanyMembers]);

  const submitCompanyMember = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCompanyId || !memberEmail.trim() || !memberDisplayName.trim()) return;
    setBusy(true); setError(null); setNotice(null); setInviteLink(null); setInviteLinkCopied(false);
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/invites`, {
        method: 'POST',
        body: JSON.stringify({ email: memberEmail.trim(), displayName: memberDisplayName.trim(), role: memberRole }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to send invite.');
      setMemberEmail(''); setMemberDisplayName(''); await loadCompanyMembers();
      if (data.instant) {
        setNotice('They already had a Watchpost account, so they were added to the team right away.');
      } else if (data.emailSent) {
        setNotice('Invite sent — they\'ll get an email to set their password and sign in. You can also copy the link below yourself as a backup.');
        if (typeof data.acceptUrl === 'string') setInviteLink(data.acceptUrl);
      } else {
        setNotice('Invite created, but the email could not be sent. Copy the link below and send it to them yourself instead.');
        if (typeof data.acceptUrl === 'string') setInviteLink(data.acceptUrl);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to send invite.'); }
    finally { setBusy(false); }
  };

  const revokeInvite = async (inviteId: number) => {
    if (!selectedCompanyId) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/invites/${inviteId}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to revoke invite.');
      await loadCompanyMembers();
      setNotice('Invite revoked.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to revoke invite.'); }
    finally { setBusy(false); }
  };

  const revokeCompanyMember = async (membershipId: number) => {
    if (!selectedCompanyId) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/members/${membershipId}`, { method:'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to revoke company membership.');
      await loadCompanyMembers();
      setNotice('Company membership revoked; its audit history was retained.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to revoke company membership.'); }
    finally { setBusy(false); }
  };



  const submitSiteAssignment = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCompanyId || !assignmentSitePk || !assignmentEmail.trim()) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await authFetch(
        `/api/organisations/${selectedCompanyId}/sites/${encodeURIComponent(assignmentSitePk)}/assignments`,
        { method: 'POST', body: JSON.stringify({ email: assignmentEmail.trim(), role: assignmentRole }) }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to assign user to site.');
      setAssignmentEmail('');
      await Promise.all([loadSiteAssignments(), loadSiteAssignmentEvents()]);
      setNotice('Site assignment saved. Operational workspace access is not enabled by this assignment yet.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign user to site.');
    } finally { setBusy(false); }
  };

  const revokeSiteAssignment = async (assignmentId: number) => {
    if (!selectedCompanyId) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await authFetch(
        `/api/organisations/${selectedCompanyId}/site-assignments/${assignmentId}`,
        { method: 'DELETE' }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to revoke site assignment.');
      await Promise.all([loadSiteAssignments(), loadSiteAssignmentEvents()]);
      setNotice('Site assignment revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke site assignment.');
    } finally { setBusy(false); }
  };


  useEffect(() => {
    if (!selectedCompanyId) { setCompanyCurrencies([]); return; }
    let cancelled = false;
    void authFetch(`/api/organisations/${selectedCompanyId}/currencies`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load currencies.');
        const rows = Array.isArray(data.currencies) ? data.currencies as { currencyCode: string; isEnabled: boolean; isDefault: boolean }[] : [];
        if (cancelled) return;
        const enabled = rows.filter((row) => row.isEnabled).map((row) => row.currencyCode);
        setCompanyCurrencies(enabled);
        setCompanyDefaultCurrency(rows.find((row) => row.isDefault)?.currencyCode ?? selectedCompany?.defaultCurrency ?? enabled[0] ?? 'USD');
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load currencies.'); });
    return () => { cancelled = true; };
  }, [authFetch, selectedCompanyId, selectedCompany?.defaultCurrency]);

  const submitCompany = async (event: FormEvent) => {
    event.preventDefault();
    if (!companyName.trim()) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await authFetch('/api/organisations', {
        method: 'POST',
        body: JSON.stringify({ name: companyName.trim(), legalName: companyLegalName.trim() || undefined, registrationNumber: companyRegistrationNumber.trim() || undefined, defaultCurrency: currency, supportedCurrencies }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to create company.');
      setCompanyName('');
      setCompanyLegalName('');
      setCompanyRegistrationNumber('');
      await loadCompanies();
      if (data.company?.id) setSelectedCompanyId(String(data.company.id));
      setNotice('Company created. Your account is its company owner.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create company.');
    } finally { setBusy(false); }
  };

  const submitClient = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCompanyId || !clientName.trim()) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/clients`, {
        method: 'POST', body: JSON.stringify({ name: clientName.trim(), legalName: clientLegalName.trim() || undefined, contactEmail: clientContactEmail.trim() || undefined, contactPhone: clientContactPhone.trim() || undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to create client.');
      setClientName('');
      setClientLegalName('');
      setClientContactEmail('');
      setClientContactPhone('');
      await loadClients();
      setNotice('Client organisation created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create client.');
    } finally { setBusy(false); }
  };

  const saveCompanyCurrencies = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCompanyId || !companyCurrencies.length || !companyCurrencies.includes(companyDefaultCurrency)) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await authFetch(`/api/organisations/${selectedCompanyId}/currencies`, {
        method: 'PUT',
        body: JSON.stringify({ currencies: companyCurrencies, defaultCurrency: companyDefaultCurrency }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save currencies.');
      setNotice('Company currency settings saved.');
      setCompanyCurrencies((data.currencies ?? []).filter((row: { isEnabled: boolean }) => row.isEnabled).map((row: { currencyCode: string }) => row.currencyCode));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save currencies.');
    } finally { setBusy(false); }
  };

  const assignSite = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCompanyId || !selectedClientId || !selectedSiteId) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const response = await authFetch(
        `/api/organisations/${selectedCompanyId}/clients/${selectedClientId}/sites/${encodeURIComponent(selectedSiteId)}`,
        { method: 'PUT' }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to assign site.');
      setNotice('Site assigned to the selected client.');
      await loadCompanySites();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign site.');
    } finally { setBusy(false); }
  };

  return (
    <section className="h-full overflow-y-auto bg-slate-50 p-4 dark:bg-slate-950 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400"><Building2 className="h-5 w-5" /><span className="text-xs font-bold uppercase tracking-wider">Company administration</span></div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">Organisations</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">Manage your security company, its client organisations and the sites you operate for them.</p>
          </div>
          <button type="button" onClick={() => void loadCompanies()} disabled={busy} className={buttonClass}><RefreshCw className="h-4 w-4" /> Refresh</button>
        </header>

        {/* This page has many forms (create company, invite, revoke, add
            site, etc.) sharing one error/notice banner. Rather than each
            form scrolling the page back to the top to show it, pin the
            banner to the top of the scroll area so it stays visible
            wherever on the page you submitted something. */}
        {(error || notice) && (
          <div className="sticky top-0 z-10 -mx-4 px-4 pb-2 pt-0 sm:-mx-6 sm:px-6 bg-slate-50 dark:bg-slate-950">
            {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 shadow-sm dark:border-red-900 dark:bg-red-950/90 dark:text-red-300">{error}</div>}
            {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 shadow-sm dark:border-emerald-900 dark:bg-emerald-950/90 dark:text-emerald-300">{notice}</div>}
            {inviteLink && (
              <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 shadow-sm dark:border-blue-900 dark:bg-blue-950/90 dark:text-blue-200">
                <p className="mb-2 font-semibold">Invite link (copy and send this yourself):</p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 min-w-0 break-all rounded bg-white/70 px-2 py-1 text-xs dark:bg-slate-900/60">{inviteLink}</code>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(inviteLink);
                        setInviteLinkCopied(true);
                        setTimeout(() => setInviteLinkCopied(false), 2500);
                      } catch { /* clipboard access can fail silently; the link is still selectable/visible above */ }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Copy className="h-3.5 w-3.5" /> {inviteLinkCopied ? 'Copied!' : 'Copy link'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Your security companies</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Your signed-in account only sees companies where it has an active membership.</p>
            {busy && companies.length === 0 ? <div className="flex items-center gap-2 py-8 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading companies…</div> :
              companies.length === 0 ? <p className="py-6 text-sm text-slate-500">No company is linked to this account yet. Create your security company to begin.</p> :
              <div className="mt-4 space-y-2">{companies.map((company) => <button key={company.id} type="button" onClick={() => setSelectedCompanyId(String(company.id))} className={`w-full rounded-lg border p-3 text-left transition-colors ${selectedCompanyId === String(company.id) ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'}`}><span className="block font-semibold text-slate-900 dark:text-white">{company.name}</span><span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{company.role.replaceAll('_', ' ')} · {company.defaultCurrency}</span></button>)}</div>}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Create a company</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">The account creating the company automatically becomes its owner.</p>
            <form onSubmit={submitCompany} className="mt-4 space-y-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Company name<input className={inputClass + ' mt-1'} value={companyName} onChange={(e) => setCompanyName(e.target.value)} maxLength={160} required placeholder="e.g. Watchpost Security Services" /></label>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Legal name (optional)<input className={inputClass + ' mt-1'} value={companyLegalName} onChange={(e) => setCompanyLegalName(e.target.value)} maxLength={200} placeholder="Registered legal entity name" /></label>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Registration number (optional)<input className={inputClass + ' mt-1'} value={companyRegistrationNumber} onChange={(e) => setCompanyRegistrationNumber(e.target.value)} maxLength={100} placeholder="Company registration number" /></label>
              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-slate-600 dark:text-slate-300">Currencies enabled for this company</legend>
                <div className="grid grid-cols-2 gap-2">
                  {CURRENCY_OPTIONS.map((option) => (
                    <label key={option.code} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <input type="checkbox" checked={supportedCurrencies.includes(option.code)} onChange={(event) => {
                        const next = event.target.checked ? [...supportedCurrencies, option.code] : supportedCurrencies.filter((code) => code !== option.code);
                        if (next.length) {
                          setSupportedCurrencies(next);
                          if (!next.includes(currency)) setCurrency(next[0]);
                        }
                      }} />
                      {option.code} — {option.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Default currency
                <select className={inputClass + ' mt-1'} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCY_OPTIONS.filter((option) => supportedCurrencies.includes(option.code)).map((option) => <option key={option.code} value={option.code}>{option.code} — {option.label}</option>)}
                </select>
              </label>
              <button className={buttonClass} disabled={busy || !companyName.trim()}><Plus className="h-4 w-4" /> Create company</button>
            </form>
          </section>
        </div>

        
        {selectedCompany && canAdministerCompany && (
          <CompanyControlRoomView authFetch={authFetch} companyId={selectedCompanyId} />
        )}

        {selectedCompany && canAdministerCompany && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Company team</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Invite an operator by name and email. They'll get an email to set a password and sign in — if they already have a Watchpost account, they're added right away instead.</p>
          <form onSubmit={submitCompanyMember} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_200px_auto]">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Name
              <input type="text" className={inputClass+' mt-1'} value={memberDisplayName} onChange={(e)=>setMemberDisplayName(e.target.value)} required placeholder="Jane Dlamini" />
            </label>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Email
              <input type="email" className={inputClass+' mt-1'} value={memberEmail} onChange={(e)=>setMemberEmail(e.target.value)} required placeholder="colleague@example.com" />
            </label>
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Company role
              <select className={inputClass+' mt-1'} value={memberRole} onChange={(e)=>setMemberRole(e.target.value)}>
                {selectedCompany.role === 'company_owner' && <option value="system_admin">System administrator</option>}
                {['company_owner','system_admin'].includes(selectedCompany.role) && <option value="operations_manager">Operations manager</option>}
                <option value="area_manager">Area manager</option><option value="hr_officer">HR officer</option><option value="finance_officer">Finance officer</option><option value="dispatcher">Dispatcher (Control Room only)</option>
              </select>
            </label>
            <div className="flex items-end"><button className={buttonClass} disabled={busy || !memberEmail.trim() || !memberDisplayName.trim()}><Plus className="h-4 w-4"/> Invite</button></div>
          </form>
          <div className="mt-4 space-y-2">
            {companyMembers.length === 0 ? <p className="text-sm text-slate-500">No company team memberships found.</p> : companyMembers.map((member) => <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
              <div><div className="text-sm font-medium text-slate-900 dark:text-white">{member.displayName || member.email}</div><div className="mt-1 text-xs text-slate-500">{member.email} · {member.role.replaceAll('_',' ')} · {member.status}</div></div>
              {member.status === 'active' && canManageMemberRole(selectedCompany.role, member.role) && <button type="button" onClick={()=>void revokeCompanyMember(member.id)} disabled={busy} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300">Revoke</button>}
            </div>)}
          </div>
          {companyInvites.length > 0 && <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Invites</h3>
            <div className="mt-3 space-y-2">{companyInvites.map((invite) => <div key={invite.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-white">{invite.displayName || invite.email}</div>
                <div className="mt-1 text-xs text-slate-500">{invite.email} · {invite.role.replaceAll('_',' ')} · {' '}
                  {invite.status === 'pending' && <span className="font-semibold text-amber-600 dark:text-amber-400">Invited, not yet signed up</span>}
                  {invite.status === 'accepted' && <span className="font-semibold text-emerald-600 dark:text-emerald-400">Signed up{invite.acceptedAt ? ` ${new Date(invite.acceptedAt).toLocaleDateString()}` : ''}</span>}
                </div>
              </div>
              {invite.status === 'pending' && <button type="button" onClick={()=>void revokeInvite(invite.id)} disabled={busy} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300">Revoke invite</button>}
            </div>)}</div>
          </div>}
          <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700"><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Membership audit history</h3>
            <div className="mt-3 space-y-2">{companyMembershipEvents.length === 0 ? <p className="text-xs text-slate-500">No membership events recorded.</p> : companyMembershipEvents.map((event)=><div key={event.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700"><div className="font-medium text-slate-800 dark:text-slate-100">{event.action} · {event.role.replaceAll('_',' ')}</div><div className="mt-1 text-slate-500">Target UID: {event.targetUid || 'Unavailable'} · Actor UID: {event.actorUid || 'Unavailable'} · {new Date(event.occurredAt).toLocaleString()}</div></div>)}</div>
          </div>
        </section>}
{selectedCompany && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-base font-semibold text-slate-900 dark:text-white">{selectedCompany.name} — clients</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Client organisations are kept within this security company.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{clients.length} clients</span></div>
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <div className="space-y-2">
              {clients.length === 0 ? (
                <p className="text-sm text-slate-500">No clients have been added yet.</p>
              ) : clients.map((client) => (
                <div key={client.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                  <div className="font-medium text-slate-900 dark:text-white">{client.name}</div>
                  {client.contactEmail && <div className="mt-1 text-xs text-slate-500">{client.contactEmail}</div>}
                </div>
              ))}
            </div>
            {canAdministerCompany ? (
              <form onSubmit={submitClient} className="space-y-3 rounded-lg bg-slate-50 p-4 dark:bg-slate-950">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Add a client</h3>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Client name
                  <input className={inputClass + ' mt-1'} value={clientName} onChange={(e) => setClientName(e.target.value)} maxLength={160} required placeholder="e.g. Riverside Shopping Centre" />
                </label>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Legal name (optional)
                  <input className={inputClass + ' mt-1'} value={clientLegalName} onChange={(e) => setClientLegalName(e.target.value)} maxLength={200} placeholder="Registered client name" />
                </label>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Contact email (optional)
                  <input type="email" className={inputClass + ' mt-1'} value={clientContactEmail} onChange={(e) => setClientContactEmail(e.target.value)} maxLength={254} placeholder="contact@example.com" />
                </label>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Contact phone (optional)
                  <input className={inputClass + ' mt-1'} value={clientContactPhone} onChange={(e) => setClientContactPhone(e.target.value)} maxLength={40} placeholder="+263…" />
                </label>
                <button className={buttonClass} disabled={busy || !clientName.trim()}><Plus className="h-4 w-4" /> Add client</button>
              </form>
            ) : (
              <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-950">Your company role allows viewing clients but not managing them.</p>
            )}
          </div>
        </section>}

        {selectedCompany && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {selectedCompany && canAdministerCompany && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Company currencies</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Enable the currencies your company accepts and choose the default for new financial records.</p>
          <form onSubmit={saveCompanyCurrencies} className="mt-4 space-y-4">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {CURRENCY_OPTIONS.map((option) => (
                <label key={option.code} className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-300">
                  <input type="checkbox" checked={companyCurrencies.includes(option.code)} onChange={(event) => {
                    const next = event.target.checked ? [...companyCurrencies, option.code] : companyCurrencies.filter((code) => code !== option.code);
                    if (next.length) {
                      setCompanyCurrencies(next);
                      if (!next.includes(companyDefaultCurrency)) setCompanyDefaultCurrency(next[0]);
                    }
                  }} />
                  <span><strong>{option.code}</strong><span className="ml-1 text-xs text-slate-500">{option.label}</span></span>
                </label>
              ))}
            </div>
            <label className="block max-w-xs text-xs font-medium text-slate-600 dark:text-slate-300">Default currency
              <select className={inputClass + ' mt-1'} value={companyDefaultCurrency} onChange={(e) => setCompanyDefaultCurrency(e.target.value)}>
                {CURRENCY_OPTIONS.filter((option) => companyCurrencies.includes(option.code)).map((option) => <option key={option.code} value={option.code}>{option.code} — {option.label}</option>)}
              </select>
            </label>
            <button className={buttonClass} disabled={busy || companyCurrencies.length === 0}>Save currency settings</button>
          </form>
        </section>}

        {selectedCompany && <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Sites in this company</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Sites already linked to this security company and their client allocation.</p>
          {companySites.length === 0 ? <p className="mt-4 text-sm text-slate-500">No sites have been linked to this company yet.</p> : (
            <div className="mt-4 grid gap-2 md:grid-cols-2">
              {companySites.map((site) => (
                <div key={site.siteId} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                  <div className="font-medium text-slate-900 dark:text-white">{site.name}</div>
                  <div className="mt-1 text-xs text-slate-500">{site.address}</div>
                  <div className="mt-2 text-xs text-slate-600 dark:text-slate-300">Client: {site.clientName ?? 'Unassigned'}</div>
                </div>
              ))}
            </div>
          )}
        </section>}

          {canAdministerCompany && <section className="mb-6 rounded-lg border border-slate-200 p-4 dark:border-slate-700">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Site team assignments</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Assign a verified Watchpost account to a site and choose its operational role. Ask each person to sign in to Watchpost before assigning them.</p>
            <form onSubmit={submitSiteAssignment} className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Existing user email
                <input type="email" className={inputClass + ' mt-1'} value={assignmentEmail} onChange={(e) => setAssignmentEmail(e.target.value)} required placeholder="guard@example.com" />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Site
                <select className={inputClass + ' mt-1'} value={assignmentSitePk} onChange={(e) => setAssignmentSitePk(e.target.value)} required>
                  <option value="">Choose site</option>
                  {companySites.map((site) => <option key={site.sitePk} value={String(site.sitePk)}>{site.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Role
                <select className={inputClass + ' mt-1'} value={assignmentRole} onChange={(e) => setAssignmentRole(e.target.value as 'site_supervisor' | 'guard' | 'gatehouse_operator')}>
                  <option value="guard">Guard</option>
                  <option value="site_supervisor">Site supervisor</option>
                  <option value="gatehouse_operator">Gatehouse / reception operator</option>
                </select>
              </label>
              <div className="flex items-end"><button className={buttonClass} disabled={busy || !assignmentSitePk || !assignmentEmail.trim()}><Plus className="h-4 w-4" /> Assign</button></div>
            </form>
            <div className="mt-4 space-y-2">
              {siteAssignments.length === 0 ? <p className="text-sm text-slate-500">No site team assignments have been recorded.</p> : siteAssignments.map((assignment) => (
                <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white">{assignment.displayName || assignment.email}</div>
                    <div className="text-xs text-slate-500">{assignment.email} · {assignment.siteName} · {assignment.role.replaceAll('_', ' ')}</div>
                    <div className="mt-1 text-xs text-slate-500">Status: {assignment.status}</div>
                  </div>
                  {assignment.status === 'active' && <button type="button" onClick={() => void revokeSiteAssignment(assignment.id)} disabled={busy} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-300">Revoke</button>}
                </div>
              ))}
            </div>
            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Assignment activity history</h3>
              <p className="mt-1 text-xs text-slate-500">The system records the administrator UID, assigned user, role and timestamp for each assignment or revocation. Latest 200 events are shown.</p>
              <div className="mt-3 space-y-2">
                {siteAssignmentEvents.length === 0 ? <p className="text-sm text-slate-500">No assignment events recorded yet.</p> : siteAssignmentEvents.map((event) => (
                  <div key={event.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                    <div className="font-medium text-slate-800 dark:text-slate-100">{event.action === 'assigned' ? 'Assigned' : 'Revoked'} · {event.siteName} · {event.role.replaceAll('_', ' ')}</div>
                    <div className="mt-1 text-slate-500">Target UID: {event.targetUid || 'Account unavailable'} · Actor UID: {event.actorUid || 'Account unavailable'}</div>
                    <div className="mt-1 text-slate-500">{new Date(event.occurredAt).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            </div>
            <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">Active assignments grant access to the selected site according to the assigned role. Revoking an assignment removes that site's access.</p>
          </section>}
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Assign a monitored site</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Only sites owned by your signed-in account can currently be linked. Company-wide site access is not enabled by this action.</p>
          {!canAdministerCompany ? (
            <p className="mt-4 text-sm text-slate-500">Your company role does not allow site assignments.</p>
          ) : sites.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Create or add a site first using Edit Sites in the navigation.</p>
          ) : clients.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Add a client before assigning sites.</p>
          ) : (
            <form onSubmit={assignSite} className="mt-4 grid gap-3 md:grid-cols-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Client
                <select className={inputClass + ' mt-1'} value={selectedClientId} onChange={(e) => setSelectedClientId(e.target.value)} required>
                  <option value="">Choose client</option>
                  {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Site
                <select className={inputClass + ' mt-1'} value={selectedSiteId} onChange={(e) => setSelectedSiteId(e.target.value)} required>
                  <option value="">Choose site</option>
                  {sites.map((site) => <option key={site.id} value={site.id}>{site.name}</option>)}
                </select>
              </label>
              <div className="flex items-end"><button className={buttonClass + ' w-full'} disabled={busy || !selectedClientId || !selectedSiteId}>Assign site</button></div>
            </form>
          )}
        </section>}
      </div>
    </section>
  );
}
