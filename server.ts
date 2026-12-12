// Must run before any import that reaches src/db/index.ts (which creates the
// Postgres pool from process.env at module-evaluation time) — otherwise local
// dev silently builds the pool with blank SQL_* values before .env has loaded,
// and the pg client falls back to localhost, producing ECONNREFUSED. Railway
// itself is unaffected (it injects real env vars before Node starts at all),
// which is why this only breaks local development.
import 'dotenv/config';
import {
  assignOwnedSiteToClient,
  createClientForCompany,
  createCompanyForUser,
  listClientsForCompany,
  listCompaniesForUser,
  listCurrenciesForCompany,
  updateCompanyCurrencies,
  listSitesForCompany,
  listSiteAssignmentsForCompany,
  listSiteAssignmentEventsForCompany,
  assignUserToCompanySite,
  revokeCompanySiteAssignment,
  listCompanyMembers,
  listCompanyMembershipEvents,
  assignUserToCompany,
  assertCompanyRoleAssignmentAllowed,
  revokeCompanyMembership,
} from './src/db/organisations.ts';
import { createPool } from './src/db/index.ts';
import { linkRosterGuard, listMyRosterShifts, recordGuardAttendance } from './src/db/shift-attendance.ts';
import { listActivePatrolVisits } from './src/db/patrol-progress.ts';
import { recordOverduePatrolCheckpoints } from './src/db/patrol-deadlines.ts';
import { recordRosterNoShows } from './src/db/roster-no-shows.ts';
import { recordOverdueCriticalAlerts } from './src/db/alert-escalation.ts';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { findRecentPilotGuardAccount, getOrCreateUser } from './src/db/users.ts';
import { listAssignedSitesForUser, listSitePresence, recordPresenceHeartbeat, resolveAssignedSiteContext } from './src/db/site-access.ts';
import { getCompanyOperatorPerformanceSummary, getOperatorPerformanceSummary, listCompanyPresence } from './src/db/operator-performance.ts';
import { issueCheckpointReader, issueGuardCard, listCardEligibleGuards, recordReaderTap } from './src/db/card-readers.ts';
import { rotateCheckpointCredential, verifyCheckpointCredential } from './src/db/checkpoint-credentials.ts';
import { acceptInvite, createInvite, getInviteByToken, listInvitesForCompany, revokeInvite } from './src/db/invites.ts';
import { isCompanyRole } from './src/db/company-membership-policy.ts';
import { sendInviteEmail } from './src/lib/email.ts';
import { listRegisteredVehicles, listGatehouseVehicleMatches, getVehiclePhoto, registerVehicle, setRegisteredVehicleStatus, recordVehicleMovement, listVehicleMovements, createTemporaryVehicleAuthorisation, listTemporaryVehicleAuthorisations, revokeTemporaryVehicleAuthorisation } from './src/db/vehicles.ts';
import {
  bootstrapWorkspaceForUser,
  findCheckpointByCode,
  findGuardByCardUid,
  insertActivityLogRecord,
  insertIncidentRecord,
  loadWorkspaceForUser,
  loadWorkspaceForAssignedSite,
  recordAssignedCheckpointScan,
  createAssignedIncidentRecord,
  resolveAssignedIncident,
  setAssignedSensorArmed,
  acknowledgeAssignedAlert,
  checkInAssignedVisitor,
  checkOutAssignedVisitor,
  listAssignedGatehouseVisitors,
  createAssignedPassDown,
  acknowledgeAssignedPassDown,
  appendAssignedActivity,
  updateAssignedGuardTelemetry,
  saveMapsBriefingRecord,
  updateIncidentRecordStatus,
  upsertCheckpointRecord,
  upsertGuardRecord,
  upsertPushAlertRecord,
  upsertSensorRecord,
  upsertShiftRecord,
  shiftSchedule,
  upsertSiteRecord,
  upsertVisitorRecord,
  upsertPassDownLogRecord,
  upsertArmoryWeaponRecord,
  insertArmoryHandoverRecord,
  type WorkspacePayload,
} from './src/db/operations.ts';
import type {
  ActivityLogEntry,
  Checkpoint,
  Guard,
  Incident,
  IncidentStatus,
  MapsPlaceLink,
  PushAlert,
  SensorNode,
  ShiftAssignment,
  SiteConfig,
  VisitorRecord,
  PassDownLogRecord,
  ArmoryWeaponRecord,
  ArmoryHandoverLog,
} from './src/types.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

function getGenAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Server configuration error: GEMINI_API_KEY is not configured.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getGoogleMapsApiKey(): string {
  return (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.MAPS_API_KEY ||
    ''
  ).trim();
}

/**
 * Shared secret physical checkpoint readers / controllers present to call
 * POST /api/devices/checkpoint-scan. This is a minimum-viable device-auth
 * model (one shared secret per deployment, not per-device credentials or
 * rotation) - good enough for a single site/owner deployment, not a
 * multi-tenant SaaS posture. Harden this before exposing it beyond a
 * trusted LAN/VPN.
 */
function getDeviceIngestKey(): string {
  return (process.env.DEVICE_INGEST_API_KEY || '').trim();
}

/**
 * Constant-time secret comparison. A plain `a !== b` on a shared secret
 * short-circuits at the first mismatched character, which in principle
 * leaks tiny timing differences an attacker could use (over many attempts)
 * to guess the secret one character at a time. timingSafeEqual takes the
 * same time regardless of where strings first differ. Both inputs must be
 * padded to equal length first - timingSafeEqual throws on a length
 * mismatch, which would otherwise itself leak the correct secret's length.
 */
function secretsMatch(presented: string, configured: string): boolean {
  const presentedBuf = Buffer.from(presented);
  const configuredBuf = Buffer.from(configured);
  if (presentedBuf.length !== configuredBuf.length) {
    // Still do a same-cost comparison against a dummy buffer of the
    // presented value's own length, so returning early here doesn't itself
    // become a timing signal that distinguishes "wrong length" from
    // "right length, wrong content".
    timingSafeEqual(presentedBuf, presentedBuf);
    return false;
  }
  return timingSafeEqual(presentedBuf, configuredBuf);
}

// Device/reader endpoints authenticate with a single shared secret rather
// than a per-user Google sign-in, so they get their own narrow rate limits:
// generous enough for real hardware retrying on a flaky connection, tight
// enough to make brute-forcing the secret impractical.
const deviceAuthRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and retry shortly.' },
});

// Invite lookup/acceptance is unauthenticated by design (the token itself is
// the credential), so it gets its own narrow rate limit to make guessing or
// hammering an accept attempt impractical.
const inviteAcceptRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and retry shortly.' },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });


  app.get('/api/ready', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (process.env.VITE_DEMO_MODE === 'true') {
      res.json({ ok: true });
      return;
    }
    try {
      await createPool().query(`
        SELECT sh.clocked_in_at, l.verified_checkpoint_id, u.verified_google_sign_in_at
        FROM shifts sh CROSS JOIN activity_logs l CROSS JOIN users u LIMIT 0
      `);
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  // Company onboarding and tenant discovery. Identity is always taken from the verified token.
  app.get('/api/organisations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companies = await listCompaniesForUser(req.user!.uid);
      res.json({ companies });
    } catch (error) {
      console.error('GET /api/organisations error:', error);
      res.status(500).json({ error: 'Unable to load organisations.' });
    }
  });

  app.post('/api/organisations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { name, legalName, registrationNumber, defaultCurrency, supportedCurrencies } = req.body ?? {};
      if (
        typeof name !== 'string' || !name.trim() || name.trim().length > 160 ||
        (legalName != null && (typeof legalName !== 'string' || legalName.length > 200)) ||
        (registrationNumber != null && (typeof registrationNumber !== 'string' || registrationNumber.length > 100)) ||
        (defaultCurrency != null && (typeof defaultCurrency !== 'string' || !/^[A-Za-z]{3}$/.test(defaultCurrency))) ||
        (supportedCurrencies != null && (!Array.isArray(supportedCurrencies) || supportedCurrencies.length === 0 || supportedCurrencies.length > 20 || supportedCurrencies.some((code: unknown) => typeof code !== 'string' || !/^[A-Za-z]{3}$/.test(code))))
      ) {
        res.status(400).json({ error: 'Invalid organisation details.' });
        return;
      }

      const company = await createCompanyForUser(req.user!.uid, {
        name,
        legalName,
        registrationNumber,
        defaultCurrency,
        supportedCurrencies,
      });
      res.status(201).json({ company });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('duplicate key')) {
        res.status(409).json({ error: 'An organisation with those registration details already exists.' });
        return;
      }
      console.error('POST /api/organisations error:', error);
      res.status(400).json({ error: 'Unable to create organisation with the supplied details.' });
    }
  });


  // Company team administration: existing verified Watchpost accounts only.
  app.get('/api/organisations/:companyId/members', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) { res.status(400).json({ error: 'Invalid organisation ID.' }); return; }
      const members = await listCompanyMembers(req.user!.uid, companyId);
      res.json({ members });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) { res.status(403).json({ error: 'You do not have permission to manage company memberships.' }); return; }
      console.error('GET company members error:', error);
      res.status(500).json({ error: 'Unable to load company members.' });
    }
  });

  app.get('/api/organisations/:companyId/membership-events', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) { res.status(400).json({ error: 'Invalid organisation ID.' }); return; }
      const events = await listCompanyMembershipEvents(req.user!.uid, companyId);
      res.json({ events });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) { res.status(403).json({ error: 'You do not have permission to view company membership history.' }); return; }
      console.error('GET company membership events error:', error);
      res.status(500).json({ error: 'Unable to load company membership history.' });
    }
  });

  app.post('/api/organisations/:companyId/members', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const role = req.body?.role;
      if (!Number.isSafeInteger(companyId) || companyId <= 0 || !email || email.length > 254 ||
          !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) ||
          !isCompanyRole(role) || role === 'company_owner') {
        res.status(400).json({ error: 'Provide a valid existing user email and company role.' }); return;
      }
      // Authorize before email lookup so account existence cannot be probed by non-admins.
      await assertCompanyRoleAssignmentAllowed(req.user!.uid, companyId, role);
      const firebaseUser = await adminAuth.getUserByEmail(email);
      if (!firebaseUser.emailVerified) { res.status(400).json({ error: 'The user must verify their email before being added.' }); return; }
      await getOrCreateUser(firebaseUser.uid, firebaseUser.email || email, firebaseUser.displayName || null);
      const membership = await assignUserToCompany(req.user!.uid, companyId, firebaseUser.uid, role);
      res.status(201).json({ membership });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) { res.status(403).json({ error: 'You do not have permission to assign this company role.' }); return; }
      if (message.includes('not found') || (error as { code?: string })?.code === 'auth/user-not-found') { res.status(404).json({ error: 'No verified Watchpost account was found for that email.' }); return; }
      console.error('POST company member error:', error);
      res.status(400).json({ error: 'Unable to add company member.' });
    }
  });

  app.delete('/api/organisations/:companyId/members/:membershipId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId), membershipId = Number(req.params.membershipId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(membershipId) || membershipId <= 0) {
        res.status(400).json({ error: 'Invalid organisation or membership ID.' }); return;
      }
      await revokeCompanyMembership(req.user!.uid, companyId, membershipId);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission') || message.includes('owner') || message.includes('own') || message.includes('last active')) {
        res.status(403).json({ error: message }); return;
      }
      if (message.includes('not found')) { res.status(404).json({ error: 'Company membership not found.' }); return; }
      console.error('DELETE company member error:', error);
      res.status(400).json({ error: 'Unable to revoke company membership.' });
    }
  });

  app.get('/api/organisations/:companyId/invites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) { res.status(400).json({ error: 'Invalid organisation ID.' }); return; }
      const invites = await listInvitesForCompany(req.user!.uid, companyId);
      res.json({ invites });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) { res.status(403).json({ error: 'You do not have permission to view company invites.' }); return; }
      console.error('GET company invites error:', error);
      res.status(500).json({ error: 'Unable to load company invites.' });
    }
  });

  app.post('/api/organisations/:companyId/invites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
      const role = req.body?.role;
      if (!Number.isSafeInteger(companyId) || companyId <= 0 || !email || email.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !displayName || displayName.length > 160 ||
          !isCompanyRole(role) || role === 'company_owner') {
        res.status(400).json({ error: 'Provide a valid name, email and company role.' }); return;
      }
      const result = await createInvite(req.user!.uid, companyId, email, displayName, role);
      if (result.instant) {
        res.status(201).json({ instant: true, membership: result.membership });
        return;
      }
      const acceptUrl = `${process.env.APP_URL || ''}/invite/${result.token}`;
      let emailSent = false;
      try {
        // sendInviteEmail() doesn't throw when RESEND_API_KEY isn't configured -
        // it logs the accept link and returns { sent: false } so the invite can
        // still be created in local dev without a real email provider. Report
        // that accurately instead of treating "didn't throw" as "was sent".
        const emailResult = await sendInviteEmail({
          to: email,
          inviterName: result.inviterName,
          companyName: result.companyName,
          role,
          acceptUrl,
        });
        emailSent = emailResult.sent;
      } catch (emailError) {
        console.error('Invite created but email failed to send:', emailError);
      }
      // Always return the accept link, not just when the email fails. This lets
      // the admin copy/paste it themselves (WhatsApp, SMS, etc.) as a fallback
      // to - or instead of - relying on the email provider actually delivering it.
      res.status(201).json({ instant: false, emailSent, acceptUrl });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) { res.status(403).json({ error: 'You do not have permission to invite someone at this role.' }); return; }
      if (message.includes('already pending')) { res.status(409).json({ error: message }); return; }
      console.error('POST company invite error:', error);
      res.status(400).json({ error: 'Unable to send invite.' });
    }
  });

  app.delete('/api/organisations/:companyId/invites/:inviteId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId), inviteId = Number(req.params.inviteId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(inviteId) || inviteId <= 0) {
        res.status(400).json({ error: 'Invalid organisation or invite ID.' }); return;
      }
      await revokeInvite(req.user!.uid, companyId, inviteId);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) { res.status(403).json({ error: message }); return; }
      if (message.includes('not found')) { res.status(404).json({ error: message }); return; }
      console.error('DELETE company invite error:', error);
      res.status(400).json({ error: 'Unable to revoke invite.' });
    }
  });

  // Public: the token itself is the credential, so these two routes take no auth header.
  app.get('/api/invites/:token', inviteAcceptRateLimit, async (req, res) => {
    try {
      const invite = await getInviteByToken(String(req.params.token || ''));
      if (!invite) { res.status(404).json({ error: 'This invitation is invalid or has already been used.' }); return; }
      res.json({
        email: invite.email,
        displayName: invite.displayName,
        role: invite.role,
        companyName: invite.companyName,
      });
    } catch (error) {
      console.error('GET invite lookup error:', error);
      res.status(400).json({ error: 'Unable to load this invitation.' });
    }
  });

  app.post('/api/invites/:token/accept', inviteAcceptRateLimit, async (req, res) => {
    try {
      const password = req.body?.password;
      const result = await acceptInvite(String(req.params.token || ''), password);
      res.json({ customToken: result.customToken, companyName: result.companyName, role: result.role });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      res.status(400).json({ error: message || 'Unable to accept this invitation.' });
    }
  });

  app.get('/api/organisations/:companyId/sites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) {
        res.status(400).json({ error: 'Invalid organisation ID.' });
        return;
      }
      const sites = await listSitesForCompany(req.user!.uid, companyId);
      res.json({ sites });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('do not have access')) {
        res.status(403).json({ error: 'You do not have access to this organisation.' });
        return;
      }
      console.error('GET /api/organisations/:companyId/sites error:', error);
      res.status(500).json({ error: 'Unable to load company sites.' });
    }
  });

  app.get('/api/organisations/:companyId/currencies', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) {
        res.status(400).json({ error: 'Invalid organisation ID.' });
        return;
      }
      const currencies = await listCurrenciesForCompany(req.user!.uid, companyId);
      res.json({ currencies });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('do not have access')) {
        res.status(403).json({ error: 'You do not have access to this organisation.' });
        return;
      }
      console.error('GET /api/organisations/:companyId/currencies error:', error);
      res.status(500).json({ error: 'Unable to load company currencies.' });
    }
  });

  app.put('/api/organisations/:companyId/currencies', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const { currencies, defaultCurrency } = req.body ?? {};
      if (
        !Number.isSafeInteger(companyId) || companyId <= 0 ||
        !Array.isArray(currencies) || currencies.length === 0 || currencies.length > 20 ||
        currencies.some((code: unknown) => typeof code !== 'string' || !/^[A-Za-z]{3}$/.test(code)) ||
        typeof defaultCurrency !== 'string' || !/^[A-Za-z]{3}$/.test(defaultCurrency)
      ) {
        res.status(400).json({ error: 'Invalid currency configuration.' });
        return;
      }
      const updated = await updateCompanyCurrencies(req.user!.uid, companyId, currencies, defaultCurrency);
      res.json({ currencies: updated });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('do not have permission')) {
        res.status(403).json({ error: 'You do not have permission to manage company currencies.' });
        return;
      }
      if (message.includes('do not have access')) {
        res.status(403).json({ error: 'You do not have access to this organisation.' });
        return;
      }
      console.error('PUT /api/organisations/:companyId/currencies error:', error);
      res.status(400).json({ error: 'Unable to update company currencies.' });
    }
  });

  app.get('/api/organisations/:companyId/clients', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) {
        res.status(400).json({ error: 'Invalid organisation ID.' });
        return;
      }
      const clients = await listClientsForCompany(req.user!.uid, companyId);
      res.json({ clients });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('do not have access')) {
        res.status(403).json({ error: 'You do not have access to this organisation.' });
        return;
      }
      console.error('GET /api/organisations/:companyId/clients error:', error);
      res.status(500).json({ error: 'Unable to load clients.' });
    }
  });

  app.post('/api/organisations/:companyId/clients', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const { name, legalName, contactEmail, contactPhone } = req.body ?? {};
      if (
        !Number.isSafeInteger(companyId) || companyId <= 0 ||
        typeof name !== 'string' || !name.trim() || name.trim().length > 160 ||
        (legalName != null && (typeof legalName !== 'string' || legalName.length > 200)) ||
        (contactEmail != null && (typeof contactEmail !== 'string' || contactEmail.length > 254)) ||
        (contactPhone != null && (typeof contactPhone !== 'string' || contactPhone.length > 40))
      ) {
        res.status(400).json({ error: 'Invalid client details.' });
        return;
      }
      const client = await createClientForCompany(req.user!.uid, companyId, {
        name,
        legalName,
        contactEmail,
        contactPhone,
      });
      res.status(201).json({ client });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('do not have permission')) {
        res.status(403).json({ error: 'You do not have permission to manage clients for this organisation.' });
        return;
      }
      console.error('POST /api/organisations/:companyId/clients error:', error);
      res.status(400).json({ error: 'Unable to create client with the supplied details.' });
    }
  });


  app.put('/api/organisations/:companyId/clients/:clientId/sites/:siteId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const clientId = Number(req.params.clientId);
      const siteId = req.params.siteId;
      const site = await assignOwnedSiteToClient(req.user!.uid, companyId, clientId, siteId);
      res.json({ site });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission') || message.includes('not owned')) {
        res.status(403).json({ error: 'You are not authorised to assign this site.' });
        return;
      }
      if (message.includes('not found')) {
        res.status(404).json({ error: 'Site or client not found.' });
        return;
      }
      console.error('PUT /api/organisations/:companyId/clients/:clientId/sites/:siteId error:', error);
      res.status(400).json({ error: 'Unable to assign site.' });
    }
  });

  // Site assignment administration. Assignments are metadata only until operational
  // routes are migrated to site-owner-aware authorization; this does not grant workspace access.
  app.get('/api/organisations/:companyId/presence', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) {
        res.status(400).json({ error: 'Invalid organisation ID.' });
        return;
      }
      const presence = await listCompanyPresence(req.user!.uid, companyId);
      res.json({ presence });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) {
        res.status(403).json({ error: 'You do not have permission to view this company\'s control room data.' });
        return;
      }
      console.error('GET company presence error:', error);
      res.status(500).json({ error: 'Unable to load company presence.' });
    }
  });

  app.get('/api/organisations/:companyId/operator-performance', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) {
        res.status(400).json({ error: 'Invalid organisation ID.' });
        return;
      }
      const sinceRaw = typeof req.query.since === 'string' ? new Date(req.query.since) : null;
      const untilRaw = typeof req.query.until === 'string' ? new Date(req.query.until) : null;
      const now = new Date();
      const until = untilRaw && !Number.isNaN(untilRaw.getTime()) ? untilRaw : now;
      const since = sinceRaw && !Number.isNaN(sinceRaw.getTime())
        ? sinceRaw
        : new Date(until.getTime() - 7 * 24 * 60 * 60 * 1000);
      if (since >= until || until.getTime() - since.getTime() > 90 * 24 * 60 * 60 * 1000) {
        res.status(400).json({ error: 'Invalid date range: since must be before until, spanning at most 90 days.' });
        return;
      }
      const summary = await getCompanyOperatorPerformanceSummary(req.user!.uid, companyId, since, until);
      res.json({ summary, since: since.toISOString(), until: until.toISOString() });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) {
        res.status(403).json({ error: 'You do not have permission to view this company\'s control room data.' });
        return;
      }
      console.error('GET company operator performance error:', error);
      res.status(500).json({ error: 'Unable to load company operator performance summary.' });
    }
  });

  app.get('/api/organisations/:companyId/site-assignments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) {
        res.status(400).json({ error: 'Invalid organisation ID.' });
        return;
      }
      const assignments = await listSiteAssignmentsForCompany(req.user!.uid, companyId);
      res.json({ assignments, operationalAccessEnabled: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) {
        res.status(403).json({ error: 'You do not have permission to manage site assignments.' });
        return;
      }
      console.error('GET site assignments error:', error);
      res.status(500).json({ error: 'Unable to load site assignments.' });
    }
  });

  app.get('/api/organisations/:companyId/site-assignment-events', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0) {
        res.status(400).json({ error: 'Invalid organisation ID.' });
        return;
      }
      const events = await listSiteAssignmentEventsForCompany(req.user!.uid, companyId);
      res.json({ events, operationalAccessEnabled: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) {
        res.status(403).json({ error: 'You do not have permission to view site assignment history.' });
        return;
      }
      console.error('GET site assignment events error:', error);
      res.status(500).json({ error: 'Unable to load site assignment history.' });
    }
  });

  app.post('/api/organisations/:companyId/sites/:sitePk/assignments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const role = req.body?.role;
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          !['site_supervisor', 'guard', 'gatehouse_operator'].includes(role)) {
        res.status(400).json({ error: 'Provide a valid user email and site role.' });
        return;
      }

      // Authorize before looking up the account.
      await listSiteAssignmentsForCompany(req.user!.uid, companyId);
      let targetUid: string;
      if (process.env.WATCHPOST_PILOT_ACCOUNT_DIRECTORY === 'true' &&
          process.env.RAILWAY_ENVIRONMENT_NAME === 'pilot') {
        const uid = await findRecentPilotGuardAccount(email);
        if (!uid) {
          res.status(404).json({ error: 'Ask the test account to sign in with Google within the last 15 minutes, then try again.' });
          return;
        }
        targetUid = uid;
      } else {
        const firebaseUser = await adminAuth.getUserByEmail(email);
        if (!firebaseUser.emailVerified) {
          res.status(400).json({ error: 'The user must verify their email before being assigned.' });
          return;
        }
        targetUid = firebaseUser.uid;
        await getOrCreateUser(targetUid, firebaseUser.email || email, firebaseUser.displayName || null);
      }
      const assignment = await assignUserToCompanySite(
        req.user!.uid,
        companyId,
        sitePk,
        targetUid,
        role
      );
      res.status(201).json({ assignment, operationalAccessEnabled: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) {
        res.status(403).json({ error: 'You do not have permission to assign users for this organisation.' });
        return;
      }
      if (message.includes('not found')) {
        res.status(404).json({ error: 'User or site was not found.' });
        return;
      }
      if ((error as { code?: string })?.code === 'auth/user-not-found') {
        res.status(404).json({ error: 'No Watchpost account exists for that email.' });
        return;
      }
      console.error('POST site assignment error:', error);
      res.status(400).json({ error: 'Unable to create site assignment.' });
    }
  });

  app.delete('/api/organisations/:companyId/site-assignments/:assignmentId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const assignmentId = Number(req.params.assignmentId);
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(assignmentId) || assignmentId <= 0) {
        res.status(400).json({ error: 'Invalid organisation or assignment ID.' });
        return;
      }
      await revokeCompanySiteAssignment(req.user!.uid, companyId, assignmentId);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('permission')) {
        res.status(403).json({ error: 'You do not have permission to revoke site assignments.' });
        return;
      }
      if (message.includes('not found')) {
        res.status(404).json({ error: 'Site assignment not found.' });
        return;
      }
      console.error('DELETE site assignment error:', error);
      res.status(400).json({ error: 'Unable to revoke site assignment.' });
    }
  });

  // Load persisted Cloud SQL workspace for the authenticated user
  // Assigned-site directory only. This does not grant access to operational records.
  app.get('/api/ops/assigned-sites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const sites = await listAssignedSitesForUser(req.user!.uid);
      res.json({ sites, operationalAccessEnabled: true });
    } catch (error) {
      console.error('GET /api/ops/assigned-sites error:', error);
      res.status(500).json({ error: 'Unable to load assigned sites.' });
    }
  });


  // Assigned users receive a single, exact site workspace. The site owner UID
  // is resolved server-side; callers cannot choose an owner or arbitrary siteId.
  app.get('/api/ops/organisations/:companyId/sites/:sitePk/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0) {
        res.status(400).json({ error: 'Invalid organisation or site ID.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'view_site_workspace'
      );
      if (context.role === 'gatehouse_operator') {
        res.status(403).json({ error: 'Gatehouse operators do not have access to the patrol workspace.' });
        return;
      }
      const workspace = await loadWorkspaceForAssignedSite(
        context.ownerUid, context.siteId, context.role
      );
      if (!workspace) {
        res.status(404).json({ error: 'Assigned site workspace was not found.' });
        return;
      }
      res.json({
        empty: false,
        workspace,
        patrolVisits: context.role === 'site_supervisor'
          ? await listActivePatrolVisits(context.ownerUid, context.siteId) : [],
        site: {
          sitePk: context.sitePk,
          siteId: context.siteId,
          companyId: context.companyId,
          clientId: context.clientId,
          role: context.role,
        },
        operationalAccessEnabled: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to access this site workspace.' });
        return;
      }
      console.error('GET assigned site workspace error:', error);
      res.status(500).json({ error: 'Unable to load assigned site workspace.' });
    }
  });

  app.post('/api/ops/organisations/:companyId/sites/:sitePk/presence/heartbeat', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0) {
        res.status(400).json({ error: 'Invalid organisation or site ID.' });
        return;
      }
      const result = await recordPresenceHeartbeat(req.user!.uid, companyId, sitePk);
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to send presence for this site.' });
        return;
      }
      console.error('POST presence heartbeat error:', error);
      res.status(500).json({ error: 'Unable to record presence heartbeat.' });
    }
  });

  app.get('/api/ops/organisations/:companyId/sites/:sitePk/presence', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0) {
        res.status(400).json({ error: 'Invalid organisation or site ID.' });
        return;
      }
      const presence = await listSitePresence(req.user!.uid, companyId, sitePk);
      res.json({ presence });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to view presence for this site.' });
        return;
      }
      console.error('GET site presence error:', error);
      res.status(500).json({ error: 'Unable to load site presence.' });
    }
  });

  app.get('/api/ops/organisations/:companyId/sites/:sitePk/operator-performance', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0) {
        res.status(400).json({ error: 'Invalid organisation or site ID.' });
        return;
      }
      const sinceRaw = typeof req.query.since === 'string' ? new Date(req.query.since) : null;
      const untilRaw = typeof req.query.until === 'string' ? new Date(req.query.until) : null;
      const now = new Date();
      const until = untilRaw && !Number.isNaN(untilRaw.getTime()) ? untilRaw : now;
      const since = sinceRaw && !Number.isNaN(sinceRaw.getTime())
        ? sinceRaw
        : new Date(until.getTime() - 7 * 24 * 60 * 60 * 1000);
      if (since >= until || until.getTime() - since.getTime() > 90 * 24 * 60 * 60 * 1000) {
        res.status(400).json({ error: 'Invalid date range: since must be before until, spanning at most 90 days.' });
        return;
      }
      const summary = await getOperatorPerformanceSummary(req.user!.uid, companyId, sitePk, since, until);
      res.json({ summary, since: since.toISOString(), until: until.toISOString() });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to view operator performance for this site.' });
        return;
      }
      console.error('GET operator performance error:', error);
      res.status(500).json({ error: 'Unable to load operator performance summary.' });
    }
  });

  app.get('/api/ops/organisations/:companyId/sites/:sitePk/my-roster', requireAuth, async (req: AuthRequest, res) => {
    try {
      const context = await resolveAssignedSiteContext(
        req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'shift_attendance'
      );
      res.set('Cache-Control', 'no-store').json({ shifts: await listMyRosterShifts(context, req.user!.uid) });
    } catch (error) {
      respondToAttendanceError(error, res);
    }
  });

  app.put('/api/ops/organisations/:companyId/sites/:sitePk/roster/:shiftId/guard', requireAuth, async (req: AuthRequest, res) => {
    const { guardUid } = req.body ?? {};
    if (!req.params.shiftId || req.params.shiftId.length > 160 ||
        typeof guardUid !== 'string' || !guardUid || guardUid.length > 128) {
      res.status(400).json({ error: 'Provide a shift and an assigned guard.' });
      return;
    }
    try {
      const context = await resolveAssignedSiteContext(
        req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'shift_manage'
      );
      if (!await linkRosterGuard(context, req.params.shiftId, guardUid)) {
        res.status(409).json({ error: 'Select a dated scheduled shift and an active guard at this site.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      respondToAttendanceError(error, res);
    }
  });

  app.post('/api/ops/organisations/:companyId/sites/:sitePk/roster/:shiftId/attendance', requireAuth, async (req: AuthRequest, res) => {
    const { action, occurredAt } = req.body ?? {};
    if (!req.params.shiftId || req.params.shiftId.length > 160 || (action !== 'in' && action !== 'out')) {
      res.status(400).json({ error: 'Provide a shift and attendance action.' });
      return;
    }
    let clientTime: Date | undefined;
    if (occurredAt !== undefined) {
      if (typeof occurredAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(occurredAt)) {
        res.status(400).json({ error: 'Invalid attendance time.' });
        return;
      }
      clientTime = new Date(occurredAt);
      if (!Number.isFinite(clientTime.getTime()) || clientTime.toISOString() !== occurredAt) {
        res.status(400).json({ error: 'Invalid attendance time.' });
        return;
      }
    }
    try {
      const context = await resolveAssignedSiteContext(
        req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'shift_attendance'
      );
      const recordedAt = await recordGuardAttendance(context, req.user!.uid, req.params.shiftId, action, new Date(), clientTime);
      if (!recordedAt) {
        res.status(409).json({ error: 'This attendance action is unavailable for your shift.' });
        return;
      }
      res.json({ recordedAt });
    } catch (error) {
      respondToAttendanceError(error, res);
    }
  });

  app.get('/api/ops/organisations/:companyId/sites/:sitePk/guard-cards', requireAuth, async (req: AuthRequest, res) => {
    try {
      const context = await resolveAssignedSiteContext(
        req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'checkpoint_configure'
      );
      res.set('Cache-Control', 'no-store').json({ guards: await listCardEligibleGuards(context.sitePk) });
    } catch {
      res.status(403).json({ error: 'Unable to load guard assignments at this site.' });
    }
  });

  app.post('/api/ops/organisations/:companyId/sites/:sitePk/guard-cards', requireAuth, async (req: AuthRequest, res) => {
    const guardUid = req.body?.guardUid;
    if (typeof guardUid !== 'string' || !guardUid.trim() || guardUid.length > 128) {
      res.status(400).json({ error: 'Select an active guard at this site.' });
      return;
    }
    try {
      const context = await resolveAssignedSiteContext(
        req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'checkpoint_configure'
      );
      const cardKey = await issueGuardCard(context.sitePk, guardUid);
      if (!cardKey) { res.status(404).json({ error: 'Active guard assignment not found.' }); return; }
      res.set('Cache-Control', 'no-store').status(201).json({ cardKey });
    } catch {
      res.status(403).json({ error: 'Unable to issue a guard card at this site.' });
    }
  });

  app.post('/api/ops/organisations/:companyId/sites/:sitePk/checkpoints/:checkpointId/reader', requireAuth, async (req: AuthRequest, res) => {
    try {
      const context = await resolveAssignedSiteContext(
        req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'checkpoint_configure'
      );
      const readerKey = await issueCheckpointReader(
        context.sitePk, context.ownerUid, context.siteId, String(req.params.checkpointId)
      );
      if (!readerKey) { res.status(404).json({ error: 'Checkpoint not found at this site.' }); return; }
      res.set('Cache-Control', 'no-store').status(201).json({ readerKey });
    } catch {
      res.status(403).json({ error: 'Unable to provision a checkpoint reader at this site.' });
    }
  });

  app.post('/api/reader/taps', deviceAuthRateLimit, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const outcome = await recordReaderTap(req.get('X-Reader-Key'), req.body?.cardKey, req.body?.eventId, req.body?.capturedAt);
      switch (outcome.result) {
        case 'invalid': res.status(400).json({ error: 'Invalid reader tap.' }); return;
        case 'denied': res.status(403).json({ error: 'Reader or card is not authorised.' }); return;
        case 'conflict': res.status(409).json({ error: 'Tap identifier already used.' }); return;
        case 'recorded': res.json({ ok: true, scannedAt: outcome.scannedAt }); return;
      }
    } catch {
      res.status(503).json({ error: 'Unable to record tap. Retry with the same event ID.' });
    }
  });

  // Supervisors rotate a high-entropy per-checkpoint secret. The raw secret is
  // returned once for programming an NFC tag or QR label; only its SHA-256 hash is stored.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/checkpoints/:checkpointId/credential', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const checkpointId = String(req.params.checkpointId || '');
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !checkpointId.trim() || checkpointId.length > 160) {
        res.status(400).json({ error: 'Invalid site or checkpoint identifier.' }); return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'checkpoint_configure'
      );
      if (context.role !== 'site_supervisor') {
        res.status(403).json({ error: 'Only site supervisors may provision checkpoint tags.' }); return;
      }
      const result = await rotateCheckpointCredential(
        context.ownerUid, req.user!.uid, context.siteId, checkpointId
      );
      res.status(201).json({
        credential: result.credential,
        createdAt: result.createdAt.toISOString(),
        warning: 'Copy this credential into the NFC tag or QR label now. It cannot be retrieved again.',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to provision checkpoints at this site.' }); return;
      }
      if (message.includes('Checkpoint not found')) {
        res.status(404).json({ error: 'Checkpoint not found at this site.' }); return;
      }
      console.error('POST checkpoint credential error:', error);
      res.status(400).json({ error: 'Unable to provision checkpoint credential.' });
    }
  });

  // Assigned guards and supervisors can record a scan against an existing
  // checkpoint. The checkpoint configuration itself is never accepted here.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/checkpoints/:checkpointId/scan', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const checkpointId = String(req.params.checkpointId || '');
      const credential = req.body?.credential;
      const method = req.body?.method;
      const { scanId, scannedAt } = req.body ?? {};
      let replay: { id: string; occurredAt: Date } | undefined;
      if (scanId !== undefined || scannedAt !== undefined) {
        const now = Date.now();
        const time = typeof scannedAt === 'string' ? Date.parse(scannedAt) : NaN;
        if (typeof scanId !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(scanId) ||
            !Number.isFinite(time) || time < now - 86_400_000 || time > now + 60_000) {
          res.status(400).json({ error: 'Queued scans must have a valid ID and a scan time within the last 24 hours.' });
          return;
        }
        replay = { id: scanId.toLowerCase(), occurredAt: new Date(Math.min(time, now)) };
      }
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !checkpointId.trim() || checkpointId.length > 160 ||
          typeof credential !== 'string' || credential.length > 128 ||
          !['NFC', 'QR'].includes(method)) {
        res.status(400).json({ error: 'Provide a valid checkpoint credential and NFC or QR scan method.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'checkpoint_scan'
      );
      const credentialValid = await verifyCheckpointCredential(
        context.ownerUid, context.siteId, checkpointId, credential
      );
      if (!credentialValid) {
        res.status(403).json({ error: 'Checkpoint credential is invalid, revoked or belongs to another site.' });
        return;
      }
      await recordAssignedCheckpointScan(
        context.ownerUid, req.user!.uid, context.siteId, checkpointId, method, replay
      );
      res.json({ ok: true, actorUid: req.user!.uid });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to scan checkpoints at this site.' });
        return;
      }
      if (message.includes('Checkpoint not found')) {
        res.status(404).json({ error: 'Checkpoint not found at this site.' });
        return;
      }
      console.error('POST assigned checkpoint scan error:', error);
      res.status(503).json({ error: 'Unable to record checkpoint scan. Try again.' });
    }
  });

  // Assigned guards/supervisors may create new incidents only. Status is forced
  // to OPEN and the authenticated actor is recorded server-side.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/incidents', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const supplied = req.body?.incident as Incident | undefined;
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !supplied || typeof supplied.id !== 'string' || !supplied.id.trim() ||
          typeof supplied.title !== 'string' || !supplied.title.trim() ||
          typeof supplied.description !== 'string' || typeof supplied.zone !== 'string') {
        res.status(400).json({ error: 'Invalid incident details.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'incident_create'
      );
      await createAssignedIncidentRecord(context.ownerUid, req.user!.uid, {
        ...supplied,
        siteId: context.siteId,
        status: 'OPEN' as Incident['status'],
        resolutionNote: undefined,
      });
      res.status(201).json({ ok: true, actorUid: req.user!.uid });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to report incidents at this site.' });
        return;
      }
      if ((error as { code?: string })?.code === '23505' ||
          message === 'Incident identifier conflicts with an existing report.') {
        res.status(409).json({ error: 'An incident with that identifier already exists.' });
        return;
      }
      if (message === 'Invalid incident details.') {
        res.status(400).json({ error: message });
        return;
      }
      console.error('POST assigned incident error:', error);
      res.status(503).json({ error: 'Incident storage is temporarily unavailable. Retry later.' });
    }
  });



  // Only an assigned site supervisor can resolve an incident at this exact site.
  app.patch('/api/ops/organisations/:companyId/sites/:sitePk/incidents/:incidentId/resolve', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const incidentId = String(req.params.incidentId || '');
      const resolutionNote = req.body?.resolutionNote;
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !incidentId.trim() || incidentId.length > 160 ||
          typeof resolutionNote !== 'string' || !resolutionNote.trim() ||
          resolutionNote.trim().length > 4000) {
        res.status(400).json({ error: 'A valid incident ID and resolution note are required.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'incident_resolve'
      );
      if (context.role !== 'site_supervisor') {
        res.status(403).json({ error: 'Only site supervisors may resolve incidents.' });
        return;
      }
      await resolveAssignedIncident(
        context.ownerUid, req.user!.uid, context.siteId, incidentId, resolutionNote
      );
      res.json({ ok: true, actorUid: req.user!.uid });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to resolve incidents at this site.' });
        return;
      }
      if (message.includes('Unresolved incident not found')) {
        res.status(404).json({ error: 'Unresolved incident not found at this site.' });
        return;
      }
      console.error('PATCH assigned incident resolution error:', error);
      res.status(400).json({ error: 'Unable to resolve incident.' });
    }
  });





  // Assigned site supervisors may acknowledge an active alert at their site.
  app.patch('/api/ops/organisations/:companyId/sites/:sitePk/alerts/:alertId/acknowledge', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const alertId = String(req.params.alertId || '');
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !alertId.trim() || alertId.length > 160) {
        res.status(400).json({ error: 'A valid alert identifier is required.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'alert_manage'
      );
      if (context.role !== 'site_supervisor') {
        res.status(403).json({ error: 'Only site supervisors may manage alerts.' });
        return;
      }
      await acknowledgeAssignedAlert(
        context.ownerUid, req.user!.uid, context.siteId, alertId
      );
      res.json({ ok: true, actorUid: req.user!.uid });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to acknowledge alerts at this site.' });
        return;
      }
      if (message.includes('Active alert not found')) {
        res.status(404).json({ error: 'Active alert not found at this site.' });
        return;
      }
      console.error('PATCH assigned alert acknowledgement error:', error);
      res.status(400).json({ error: 'Unable to acknowledge alert.' });
    }
  });


  // Assigned site supervisors may arm/disarm an existing sensor, but cannot
  // change sensor configuration or create new sensor records through this route.
  app.patch('/api/ops/organisations/:companyId/sites/:sitePk/sensors/:sensorId/armed', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const sensorId = String(req.params.sensorId || '');
      const armed = req.body?.armed;
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !sensorId.trim() || sensorId.length > 160 || typeof armed !== 'boolean') {
        res.status(400).json({ error: 'A valid sensor ID and boolean armed state are required.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'sensor_manage'
      );
      if (context.role !== 'site_supervisor') {
        res.status(403).json({ error: 'Only site supervisors may manage sensors.' });
        return;
      }
      await setAssignedSensorArmed(
        context.ownerUid, req.user!.uid, context.siteId, sensorId, armed
      );
      res.json({ ok: true, actorUid: req.user!.uid });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to manage sensors at this site.' });
        return;
      }
      if (message.includes('Sensor not found')) {
        res.status(404).json({ error: 'Sensor not found at this site.' });
        return;
      }
      console.error('PATCH assigned sensor armed state error:', error);
      res.status(400).json({ error: 'Unable to update sensor armed state.' });
    }
  });


  // Only assigned site supervisors may change limited guard telemetry/status fields.
  app.patch('/api/ops/organisations/:companyId/sites/:sitePk/guards/:guardId/telemetry', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const guardId = req.params.guardId;
      const patch = req.body ?? {};
      const allowed = new Set(['status', 'batteryPct', 'radioDbm', 'lastCheckInSecAgo', 'posX', 'posY']);
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          typeof guardId !== 'string' || !guardId || guardId.length > 128 ||
          !patch || typeof patch !== 'object' || Array.isArray(patch) ||
          Object.keys(patch).length === 0 ||
          Object.keys(patch).some((key) => !allowed.has(key))) {
        res.status(400).json({ error: 'Invalid guard telemetry update.' });
        return;
      }
      const statuses = ['ON_PATROL', 'STATIONARY', 'OVERDUE_CHECKIN', 'ALERT', 'OFF_DUTY'];
      if (patch.status !== undefined && !statuses.includes(patch.status)) {
        res.status(400).json({ error: 'Invalid guard status.' });
        return;
      }
      const ranges: Record<string, [number, number]> = {
        batteryPct: [0, 100],
        radioDbm: [-200, 0],
        lastCheckInSecAgo: [0, 86400],
        posX: [0, 10000],
        posY: [0, 10000],
      };
      for (const [key, [min, max]] of Object.entries(ranges)) {
        if (patch[key] !== undefined &&
            (!Number.isInteger(patch[key]) || patch[key] < min || patch[key] > max)) {
          res.status(400).json({ error: 'Invalid telemetry value: ' + key });
          return;
        }
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'guard_telemetry_write'
      );
      if (context.role !== 'site_supervisor') {
        res.status(403).json({ error: 'Only site supervisors can update guard telemetry.' });
        return;
      }
      await updateAssignedGuardTelemetry(
        context.ownerUid, req.user!.uid, context.siteId, guardId, patch
      );
      res.json({ ok: true, actorUid: req.user!.uid });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to manage guards at this site.' });
        return;
      }
      if (message.includes('Guard not found')) {
        res.status(404).json({ error: 'Guard not found at this site.' });
        return;
      }
      console.error('PATCH assigned guard telemetry error:', error);
      res.status(400).json({ error: 'Unable to update guard telemetry.' });
    }
  });

  // Guards and supervisors can append a constrained activity event to their assigned site.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/activity', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const { type, message } = req.body ?? {};
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !['CHECKIN', 'DISPATCH', 'ALERT'].includes(type) ||
          typeof message !== 'string' || !message.trim() || message.trim().length > 1000) {
        res.status(400).json({ error: 'Provide a valid activity type and message.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'activity_append'
      );
      await appendAssignedActivity(context.ownerUid, req.user!.uid, context.siteId, {
        type, message,
      });
      res.status(201).json({ ok: true, actorUid: req.user!.uid });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to append activity at this site.' });
        return;
      }
      console.error('POST assigned activity error:', error);
      res.status(400).json({ error: 'Unable to append site activity.' });
    }
  });


  app.get('/api/ops/vehicles/:siteId/:vehicleId/photo', requireAuth, async (req: AuthRequest, res) => {
    try {
      const image = await getVehiclePhoto(req.user!.uid, String(req.params.siteId), Number(req.params.vehicleId));
      if (!image) { res.status(404).json({ error: 'Vehicle photo not found.' }); return; }
      res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      res.type('image/jpeg').send(image);
    } catch (error) {
      console.error('Vehicle photo read failed:', error);
      res.status(503).json({ error: 'Vehicle photo is temporarily unavailable.' });
    }
  });

  app.get('/api/ops/organisations/:companyId/sites/:sitePk/vehicles/:vehicleId/photo', requireAuth, async (req: AuthRequest, res) => {
    try {
      const site = await resolveAssignedSiteContext(
        req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'vehicle_manage'
      );
      const image = await getVehiclePhoto(site.ownerUid, site.siteId, Number(req.params.vehicleId));
      if (!image) { res.status(404).json({ error: 'Vehicle photo not found.' }); return; }
      res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      res.type('image/jpeg').send(image);
    } catch {
      res.status(404).json({ error: 'Vehicle photo not found.' });
    }
  });

  // Owner-workspace vehicle management. Site ownership is checked inside each service.
  app.get('/api/ops/vehicles/:siteId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const vehicles = await listRegisteredVehicles(req.user!.uid, String(req.params.siteId), String(req.query.search ?? '').slice(0, 100));
      res.json({ vehicles });
    } catch (error) {
      console.error('GET vehicle register error:', error);
      res.status(404).json({ error: 'Unable to load vehicle register for this site.' });
    }
  });

  app.post('/api/ops/vehicles/:siteId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const vehicle = await registerVehicle(req.user!.uid, req.user!.uid, String(req.params.siteId), req.body?.vehicle ?? {});
      res.status(201).json({ vehicle });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.toLowerCase().includes('unique constraint')) {
        res.status(409).json({ error: 'That registration number is already registered at this site.' }); return;
      }
      console.error('POST vehicle registration error:', error);
      res.status(400).json({ error: message || 'Unable to register vehicle.' });
    }
  });

  app.patch('/api/ops/vehicles/:siteId/:vehicleId/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const vehicleId = Number(req.params.vehicleId), status = req.body?.status;
      if (!Number.isSafeInteger(vehicleId) || vehicleId <= 0 || !['active', 'suspended', 'expired'].includes(status)) {
        res.status(400).json({ error: 'Invalid vehicle status update.' }); return;
      }
      const vehicle = await setRegisteredVehicleStatus(req.user!.uid, req.user!.uid, String(req.params.siteId), vehicleId, status);
      res.json({ vehicle });
    } catch (error) {
      console.error('PATCH vehicle status error:', error);
      res.status(404).json({ error: 'Vehicle not found for this site.' });
    }
  });

  app.post('/api/ops/vehicles/:siteId/movements', requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await recordVehicleMovement(req.user!.uid, req.user!.uid, String(req.params.siteId), req.body?.movement ?? {});
      res.status(result.authorised ? 201 : 200).json(result);
    } catch (error) {
      console.error('POST vehicle movement error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to record vehicle movement.' });
    }
  });


  app.get('/api/ops/vehicles/:siteId/temporary-authorisations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const records = await listTemporaryVehicleAuthorisations(req.user!.uid, String(req.params.siteId));
      res.json({ authorisations: records });
    } catch (error) {
      console.error('GET temporary vehicle authorisations error:', error);
      res.status(404).json({ error: 'Unable to load temporary vehicle approvals.' });
    }
  });

  app.post('/api/ops/vehicles/:siteId/temporary-authorisations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const record = await createTemporaryVehicleAuthorisation(req.user!.uid, req.user!.uid, String(req.params.siteId), req.body?.authorisation ?? {});
      res.status(201).json({ authorisation: record });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to record reception approval.' });
    }
  });

  app.delete('/api/ops/vehicles/:siteId/temporary-authorisations/:authorisationId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.authorisationId);
      if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: 'Invalid authorisation ID.' }); return; }
      const record = await revokeTemporaryVehicleAuthorisation(req.user!.uid, String(req.params.siteId), id);
      res.json({ authorisation: record });
    } catch (error) {
      res.status(404).json({ error: 'Active temporary approval not found.' });
    }
  });

  app.get('/api/ops/vehicles/:siteId/movements', requireAuth, async (req: AuthRequest, res) => {
    try {
      const movements = await listVehicleMovements(req.user!.uid, String(req.params.siteId));
      res.json({ movements });
    } catch (error) {
      console.error('GET vehicle movement history error:', error);
      res.status(404).json({ error: 'Unable to load vehicle movement history.' });
    }
  });

  app.get('/api/ops/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const workspace = await loadWorkspaceForUser(uid);
      if (!workspace) {
        res.json({ empty: true });
        return;
      }
      res.json({ empty: false, workspace });
    } catch (error) {
      console.error('GET /api/ops/workspace error:', error);
      res.status(500).json({ error: 'Unable to load workspace data.' });
    }
  });

  // Initialize or reset the user's Cloud SQL workspace
  app.post('/api/ops/bootstrap', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { workspace, reset } = req.body as {
        workspace?: WorkspacePayload;
        reset?: boolean;
      };
      if (!workspace || !workspace.sites || !Array.isArray(workspace.guards)) {
        res.status(400).json({ error: 'Invalid workspace payload.' });
        return;
      }
      await bootstrapWorkspaceForUser(uid, workspace, Boolean(reset));
      const loaded = await loadWorkspaceForUser(uid);
      res.json({ workspace: loaded });
    } catch (error) {
      console.error('POST /api/ops/bootstrap error:', error);
      res.status(500).json({ error: 'Unable to save workspace data.' });
    }
  });

  // Save or create a monitored facility
  app.put('/api/ops/sites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { site, starterGuards, starterCheckpoints, starterSensors, starterShifts } =
        req.body as {
          site?: SiteConfig;
          starterGuards?: Guard[];
          starterCheckpoints?: Checkpoint[];
          starterSensors?: SensorNode[];
          starterShifts?: ShiftAssignment[];
        };

      if (!site || !site.id || !site.name || !site.address) {
        res.status(400).json({ error: 'Invalid site payload.' });
        return;
      }

      await upsertSiteRecord(uid, site);
      if (Array.isArray(starterGuards)) {
        await Promise.all(starterGuards.map((g) => upsertGuardRecord(uid, g)));
      }
      if (Array.isArray(starterCheckpoints)) {
        await Promise.all(
          starterCheckpoints.map((c) => upsertCheckpointRecord(uid, c))
        );
      }
      if (Array.isArray(starterSensors)) {
        await Promise.all(starterSensors.map((s) => upsertSensorRecord(uid, s)));
      }
      if (Array.isArray(starterShifts)) {
        await Promise.all(starterShifts.map((sh) => upsertShiftRecord(uid, sh)));
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('PUT /api/ops/sites error:', error);
      res.status(500).json({ error: 'Unable to save facility.' });
    }
  });

  // Persist guard updates (check-ins, wellness alerts) + activity log
  app.post('/api/ops/guards/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { guards: guardList, activityEntries } = req.body as {
        guards?: Guard[];
        activityEntries?: ActivityLogEntry[];
      };

      if (Array.isArray(guardList)) {
        await Promise.all(guardList.map((g) => upsertGuardRecord(uid, g)));
      }
      if (Array.isArray(activityEntries)) {
        await Promise.all(
          activityEntries.map((entry) => insertActivityLogRecord(uid, entry))
        );
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/ops/guards/sync error:', error);
      res.status(500).json({ error: 'Unable to sync guard telemetry.' });
    }
  });

  // Legacy checkpoint writes accepted caller-supplied checkpoint objects and could
  // be forged. All authenticated scans must now use a server-verified tag secret.
  app.post('/api/ops/checkpoints/scan', requireAuth, async (_req: AuthRequest, res) => {
    res.status(410).json({
      error: 'Legacy checkpoint scans are disabled. Scan a provisioned NFC tag or secure QR label instead.',
    });
  });

  // Secure owner-workspace checkpoint scan. A checkpoint ID alone is never sufficient.
  app.post('/api/ops/checkpoints/:siteId/:checkpointId/scan', requireAuth, async (req: AuthRequest, res) => {
    try {
      const siteId = String(req.params.siteId || '');
      const checkpointId = String(req.params.checkpointId || '');
      const credential = req.body?.credential;
      const method = req.body?.method;
      if (!siteId.trim() || siteId.length > 160 || !checkpointId.trim() || checkpointId.length > 160 ||
          typeof credential !== 'string' || credential.length < 32 || credential.length > 128 ||
          !['NFC', 'QR'].includes(method)) {
        res.status(400).json({ error: 'A valid checkpoint secret and NFC or QR method are required.' }); return;
      }
      const valid = await verifyCheckpointCredential(req.user!.uid, siteId, checkpointId, credential);
      if (!valid) {
        res.status(403).json({ error: 'Checkpoint secret is invalid, revoked or belongs to another site.' }); return;
      }
      await recordAssignedCheckpointScan(req.user!.uid, req.user!.uid, siteId, checkpointId, method);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('Checkpoint not found')) {
        res.status(404).json({ error: 'Checkpoint not found in your workspace.' }); return;
      }
      console.error('POST secure owner checkpoint scan error:', error);
      res.status(400).json({ error: 'Unable to record secure checkpoint scan.' });
    }
  });

  // Ingest a checkpoint scan reported by a real physical tap/NFC reader or
  // controller (ESP32 node, Wiegand+controller bridge, PoE reader, etc).
  // Not part of the browser app's own auth model: readers can't do an
  // interactive Firebase sign-in, so this is gated by a single shared
  // secret instead (see getDeviceIngestKey's caveats above). The caller
  // supplies which workspace (`uid`) owns the reader, the checkpoint's
  // printed code, and the UID of the card that was tapped.
  app.post('/api/devices/checkpoint-scan', deviceAuthRateLimit, async (req, res) => {
    try {
      const configuredKey = getDeviceIngestKey();
      if (!configuredKey) {
        res.status(503).json({
          error:
            'Device scan ingestion is not configured. Set DEVICE_INGEST_API_KEY on the server.',
        });
        return;
      }

      const presentedKey = String(req.header('x-device-key') || '').trim();
      if (!presentedKey || !secretsMatch(presentedKey, configuredKey)) {
        res.status(401).json({ error: 'Invalid or missing x-device-key.' });
        return;
      }

      const { uid, checkpointCode, cardUid } = req.body as {
        uid?: string;
        checkpointCode?: string;
        cardUid?: string;
      };

      if (!uid || !checkpointCode || !cardUid) {
        res.status(400).json({
          error: 'uid, checkpointCode and cardUid are all required.',
        });
        return;
      }

      const [checkpoint, guard] = await Promise.all([
        findCheckpointByCode(uid, checkpointCode),
        findGuardByCardUid(uid, cardUid),
      ]);

      if (!checkpoint) {
        res.status(404).json({ error: `No checkpoint found with code "${checkpointCode}".` });
        return;
      }
      if (!guard) {
        res.status(404).json({ error: `No guard is issued card "${cardUid}".` });
        return;
      }

      const updatedCheckpoint: Checkpoint = {
        ...checkpoint,
        lastScannedSecAgo: 0,
        lastGuardName: guard.name,
        // Node's native TypeScript type-stripping (used to run this file directly
        // in production) can't execute real `enum` declarations, so we reference
        // the string literal values from src/types.ts instead of importing the
        // runtime enum objects.
        status: 'VERIFIED' as Checkpoint['status'],
      };

      const updatedGuard: Guard =
        guard.status === 'OFF_DUTY'
          ? guard
          : {
              ...guard,
              lastCheckInSecAgo: 0,
              status: (guard.routeId ? 'ON_PATROL' : 'STATIONARY') as Guard['status'],
              notes: `Tapped ${checkpoint.code} at ${new Date().toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false,
              })}`,
            };

      await Promise.all([
        upsertCheckpointRecord(uid, updatedCheckpoint),
        upsertGuardRecord(uid, updatedGuard),
      ]);

      await insertActivityLogRecord(uid, {
        id: `act-${Date.now()}-${checkpoint.code}`,
        siteId: checkpoint.siteId,
        timestamp: new Date().toLocaleTimeString('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }),
        guardName: guard.name,
        callsign: guard.callsign,
        type: 'CHECKPOINT',
        message: `Checkpoint ${checkpoint.code} (${checkpoint.label}) scanned by ${guard.name} via tap card`,
      });

      res.json({
        ok: true,
        guardName: guard.name,
        checkpointLabel: checkpoint.label,
        checkpointStatus: updatedCheckpoint.status,
        guardStatus: updatedGuard.status,
      });
    } catch (error) {
      console.error('POST /api/devices/checkpoint-scan error:', error);
      res.status(500).json({ error: 'Unable to record device checkpoint scan.' });
    }
  });

  // Create incident + photo evidence
  app.post('/api/ops/incidents', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { incident, activityEntry } = req.body as {
        incident?: Incident;
        activityEntry?: ActivityLogEntry;
      };
      if (!incident || !incident.id || !incident.title) {
        res.status(400).json({ error: 'Invalid incident payload.' });
        return;
      }
      await insertIncidentRecord(uid, incident);
      if (activityEntry) {
        await insertActivityLogRecord(uid, activityEntry);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/ops/incidents error:', error);
      res.status(500).json({ error: 'Unable to create incident.' });
    }
  });

  // Update incident status
  app.patch(
    '/api/ops/incidents/:incidentId',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const incidentId = String(req.params.incidentId);
        const { status, resolutionNote } = req.body as {
          status?: IncidentStatus;
          resolutionNote?: string;
        };
        if (!status) {
          res.status(400).json({ error: 'Missing status.' });
          return;
        }
        await updateIncidentRecordStatus(uid, incidentId, status, resolutionNote);
        res.json({ ok: true });
      } catch (error) {
        console.error('PATCH /api/ops/incidents error:', error);
        res.status(500).json({ error: 'Unable to update incident.' });
      }
    }
  );

  // Toggle sensor armed state
  app.patch('/api/ops/sensors', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { sensor } = req.body as { sensor?: SensorNode };
      if (!sensor || !sensor.id) {
        res.status(400).json({ error: 'Invalid sensor payload.' });
        return;
      }
      await upsertSensorRecord(uid, sensor);
      res.json({ ok: true });
    } catch (error) {
      console.error('PATCH /api/ops/sensors error:', error);
      res.status(500).json({ error: 'Unable to update sensor.' });
    }
  });

  // Create or update push alert
  app.post('/api/ops/alerts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { alert, activityEntry } = req.body as {
        alert?: PushAlert;
        activityEntry?: ActivityLogEntry;
      };
      if (!alert || !alert.id) {
        res.status(400).json({ error: 'Invalid push alert payload.' });
        return;
      }
      await upsertPushAlertRecord(uid, alert);
      if (activityEntry) {
        await insertActivityLogRecord(uid, activityEntry);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/ops/alerts error:', error);
      res.status(500).json({ error: 'Unable to save push alert.' });
    }
  });

  // Update shift assignment and linked guard
  app.patch('/api/ops/shifts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { shift, guard } = req.body as {
        shift?: ShiftAssignment;
        guard?: Guard;
      };
      if (!shift || !shift.id || !['SCHEDULED', 'ACTIVE', 'COMPLETED'].includes(shift.status)) {
        res.status(400).json({ error: 'Invalid shift payload.' });
        return;
      }
      try {
        shiftSchedule(shift);
      } catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid roster dates.' });
        return;
      }
      if (!await upsertShiftRecord(uid, shift)) {
        res.status(409).json({ error: 'This shift already has recorded guard attendance or belongs to another site.' });
        return;
      }
      if (guard) {
        await upsertGuardRecord(uid, guard);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('PATCH /api/ops/shifts error:', error);
      res.status(500).json({ error: 'Unable to update shift.' });
    }
  });



  // Registered vehicle directory: gate staff can search; only supervisors can register or suspend.
  app.get('/api/ops/organisations/:companyId/sites/:sitePk/vehicles', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId), sitePk = Number(req.params.sitePk);
      const registerView = req.query.view === 'register';
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, registerView ? 'vehicle_manage' : 'vehicle_lookup'
      );
      const search = String(req.query.search ?? '').slice(0, 100);
      const vehicles = registerView
        ? await listRegisteredVehicles(context.ownerUid, context.siteId, search)
        : await listGatehouseVehicleMatches(context.ownerUid, context.siteId, search);
      res.json({ vehicles });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to access this site vehicle register.' }); return;
      }
      console.error('GET assigned vehicle register error:', error);
      res.status(400).json({ error: 'Unable to load vehicle register.' });
    }
  });

  app.post('/api/ops/organisations/:companyId/sites/:sitePk/vehicles', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId), sitePk = Number(req.params.sitePk);
      const context = await resolveAssignedSiteContext(req.user!.uid, companyId, sitePk, 'vehicle_manage');
      const vehicle = await registerVehicle(context.ownerUid, req.user!.uid, context.siteId, req.body?.vehicle ?? {});
      res.status(201).json({ vehicle });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'Only an assigned site supervisor may register vehicles.' }); return;
      }
      if (message.toLowerCase().includes('unique constraint')) {
        res.status(409).json({ error: 'That registration number is already registered at this site.' }); return;
      }
      console.error('POST assigned vehicle registration error:', error);
      res.status(400).json({ error: 'Unable to register vehicle.' });
    }
  });

  app.patch('/api/ops/organisations/:companyId/sites/:sitePk/vehicles/:vehicleId/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId), sitePk = Number(req.params.sitePk), vehicleId = Number(req.params.vehicleId);
      const status = req.body?.status;
      if (!Number.isSafeInteger(vehicleId) || vehicleId <= 0 || !['active', 'suspended', 'expired'].includes(status)) {
        res.status(400).json({ error: 'Invalid vehicle status update.' }); return;
      }
      const context = await resolveAssignedSiteContext(req.user!.uid, companyId, sitePk, 'vehicle_manage');
      const vehicle = await setRegisteredVehicleStatus(context.ownerUid, req.user!.uid, context.siteId, vehicleId, status);
      res.json({ vehicle });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'Only an assigned site supervisor may change vehicle status.' }); return;
      }
      res.status(404).json({ error: 'Vehicle not found at this site.' });
    }
  });

  // Every gate decision is retained, including unknown or suspended vehicles denied entry.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/vehicle-movements', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId), sitePk = Number(req.params.sitePk);
      const context = await resolveAssignedSiteContext(req.user!.uid, companyId, sitePk, 'vehicle_entry');
      const result = await recordVehicleMovement(context.ownerUid, req.user!.uid, context.siteId, req.body?.movement ?? {});
      res.status(result.authorised ? 201 : 200).json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to record vehicle movements at this site.' }); return;
      }
      console.error('POST vehicle movement error:', error);
      res.status(400).json({ error: 'Unable to record vehicle movement.' });
    }
  });

  app.get('/api/ops/organisations/:companyId/sites/:sitePk/vehicle-movements', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId), sitePk = Number(req.params.sitePk);
      const context = await resolveAssignedSiteContext(req.user!.uid, companyId, sitePk, 'vehicle_manage');
      const movements = await listVehicleMovements(context.ownerUid, context.siteId);
      res.json({ movements });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to view vehicle history at this site.' }); return;
      }
      res.status(400).json({ error: 'Unable to load vehicle movement history.' });
    }
  });


  app.get('/api/ops/organisations/:companyId/sites/:sitePk/temporary-vehicle-authorisations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const context = await resolveAssignedSiteContext(req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'vehicle_manage');
      const authorisations = await listTemporaryVehicleAuthorisations(context.ownerUid, context.siteId);
      res.json({ authorisations });
    } catch {
      res.status(403).json({ error: 'You are not authorised to view temporary vehicle approvals.' });
    }
  });

  app.post('/api/ops/organisations/:companyId/sites/:sitePk/temporary-vehicle-authorisations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const context = await resolveAssignedSiteContext(req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'vehicle_manage');
      const authorisation = await createTemporaryVehicleAuthorisation(context.ownerUid, req.user!.uid, context.siteId, req.body?.authorisation ?? {});
      res.status(201).json({ authorisation });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'Only an assigned site supervisor may record reception approval.' }); return;
      }
      res.status(400).json({ error: message || 'Unable to record reception approval.' });
    }
  });

  app.delete('/api/ops/organisations/:companyId/sites/:sitePk/temporary-vehicle-authorisations/:authorisationId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const context = await resolveAssignedSiteContext(req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'vehicle_manage');
      const id = Number(req.params.authorisationId);
      if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: 'Invalid authorisation ID.' }); return; }
      const authorisation = await revokeTemporaryVehicleAuthorisation(context.ownerUid, context.siteId, id);
      res.json({ authorisation });
    } catch {
      res.status(403).json({ error: 'Unable to revoke temporary vehicle approval.' });
    }
  });

  // Dedicated gatehouse bootstrap: returns only visitor records for this exact assigned site.
  app.get('/api/ops/organisations/:companyId/sites/:sitePk/gatehouse', requireAuth, async (req: AuthRequest, res) => {
    try {
      const context = await resolveAssignedSiteContext(req.user!.uid, Number(req.params.companyId), Number(req.params.sitePk), 'gatehouse_view');
      const visitors = await listAssignedGatehouseVisitors(context.ownerUid, context.siteId);
      res.json({ site: { sitePk: context.sitePk, siteId: context.siteId }, visitors });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to access this gatehouse.' }); return;
      }
      console.error('GET assigned gatehouse bootstrap error:', error);
      res.status(400).json({ error: 'Unable to load gatehouse records.' });
    }
  });

  // Assigned gatehouse operators and site supervisors can check visitors in at their exact site.
  // The site, visitor ID, status and timestamps are all server-controlled.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/visitors/check-in', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const visitor = req.body?.visitor;
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !visitor || typeof visitor !== 'object' ||
          typeof visitor.visitorName !== 'string' ||
          typeof visitor.company !== 'string' ||
          typeof visitor.purpose !== 'string' ||
          typeof visitor.badgeNumber !== 'string' ||
          typeof visitor.hostPerson !== 'string' ||
          typeof visitor.receptionContactName !== 'string' || !visitor.receptionContactName.trim()) {
        res.status(400).json({ error: 'Invalid visitor check-in details.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'visitor_check_in'
      );
      const created = await checkInAssignedVisitor(
        context.ownerUid, req.user!.uid, context.siteId, visitor
      );
      res.status(201).json({ ok: true, visitor: created });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to check visitors in at this site.' });
        return;
      }
      console.error('POST assigned visitor check-in error:', error);
      res.status(400).json({ error: 'Unable to check visitor in.' });
    }
  });

  // A visitor can be checked out only once, and only from this assigned site.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/visitors/:visitorId/check-out', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const visitorId = String(req.params.visitorId || '');
      if (!Number.isSafeInteger(companyId) || companyId <= 0 ||
          !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !visitorId.trim() || visitorId.length > 160) {
        res.status(400).json({ error: 'Invalid visitor or site identifier.' });
        return;
      }
      const context = await resolveAssignedSiteContext(
        req.user!.uid, companyId, sitePk, 'visitor_check_out'
      );
      await checkOutAssignedVisitor(
        context.ownerUid, req.user!.uid, context.siteId, visitorId
      );
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') ||
          message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to check visitors out at this site.' });
        return;
      }
      if (message.includes('Visitor not found')) {
        res.status(404).json({ error: 'Visitor not found or already checked out at this site.' });
        return;
      }
      console.error('POST assigned visitor check-out error:', error);
      res.status(400).json({ error: 'Unable to check visitor out.' });
    }
  });

  // Persist visitor check-in, checkout and denial updates.
  app.post('/api/ops/visitors', requireAuth, async (req: AuthRequest, res) => {
    try {
      const visitor = req.body?.visitor as VisitorRecord | undefined;
      if (!visitor || typeof visitor.id !== 'string' || !visitor.id || typeof visitor.siteId !== 'string') {
        res.status(400).json({ error: 'Invalid visitor record.' });
        return;
      }
      await upsertVisitorRecord(req.user!.uid, visitor);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/ops/visitors error:', error);
      res.status(500).json({ error: 'Unable to save visitor record.' });
    }
  });

  // Guards and supervisors may submit a new pass-down for their assigned site.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/pass-downs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const input = req.body?.record;
      if (!Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(sitePk) || sitePk <= 0 ||
          !input || typeof input !== 'object') { res.status(400).json({ error: 'Invalid shift handover details.' }); return; }
      const context = await resolveAssignedSiteContext(req.user!.uid, companyId, sitePk, 'pass_down_create');
      const record = await createAssignedPassDown(context.ownerUid, req.user!.uid, context.siteId, input);
      res.status(201).json({ ok: true, record });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'You are not authorised to submit handovers at this site.' }); return;
      }
      if (message.toLowerCase().includes('duplicate') || message.toLowerCase().includes('unique constraint')) {
        res.status(409).json({ error: 'This handover identifier already exists.' }); return;
      }
      console.error('POST assigned pass-down error:', error);
      res.status(400).json({ error: 'Unable to submit shift handover.' });
    }
  });

  // Only site supervisors may acknowledge an assigned-site handover.
  app.post('/api/ops/organisations/:companyId/sites/:sitePk/pass-downs/:passDownId/acknowledge', requireAuth, async (req: AuthRequest, res) => {
    try {
      const companyId = Number(req.params.companyId);
      const sitePk = Number(req.params.sitePk);
      const passDownId = String(req.params.passDownId || '');
      if (!Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(sitePk) || sitePk <= 0 || !passDownId.trim()) {
        res.status(400).json({ error: 'Invalid handover identifier.' }); return;
      }
      const context = await resolveAssignedSiteContext(req.user!.uid, companyId, sitePk, 'pass_down_acknowledge');
      await acknowledgeAssignedPassDown(context.ownerUid, req.user!.uid, context.siteId, passDownId);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.includes('access denied') || message.includes('assignment not found') || message.includes('does not permit')) {
        res.status(403).json({ error: 'Only an assigned site supervisor may acknowledge handovers.' }); return;
      }
      if (message.includes('Handover not found')) { res.status(404).json({ error: 'Handover not found or already acknowledged.' }); return; }
      console.error('POST assigned pass-down acknowledgement error:', error);
      res.status(400).json({ error: 'Unable to acknowledge shift handover.' });
    }
  });
  // Persist shift handover / pass-down records.
  app.post('/api/ops/pass-downs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const record = req.body?.record as PassDownLogRecord | undefined;
      if (!record || typeof record.id !== 'string' || !record.id || typeof record.siteId !== 'string') {
        res.status(400).json({ error: 'Invalid shift handover record.' });
        return;
      }
      await upsertPassDownLogRecord(req.user!.uid, record);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/ops/pass-downs error:', error);
      res.status(500).json({ error: 'Unable to save shift handover record.' });
    }
  });

  // Persist armory inventory changes (issue / return / condition updates).
  app.post('/api/ops/armory/weapons', requireAuth, async (req: AuthRequest, res) => {
    try {
      const weapon = req.body?.weapon as ArmoryWeaponRecord | undefined;
      if (!weapon || typeof weapon.id !== 'string' || !weapon.id || typeof weapon.siteId !== 'string') {
        res.status(400).json({ error: 'Invalid armory weapon record.' });
        return;
      }
      await upsertArmoryWeaponRecord(req.user!.uid, weapon);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/ops/armory/weapons error:', error);
      res.status(500).json({ error: 'Unable to save armory weapon record.' });
    }
  });

  // Append an auditable armory shift handover.
  app.post('/api/ops/armory/handovers', requireAuth, async (req: AuthRequest, res) => {
    try {
      const handover = req.body?.handover as ArmoryHandoverLog | undefined;
      if (!handover || typeof handover.id !== 'string' || !handover.id || typeof handover.siteId !== 'string') {
        res.status(400).json({ error: 'Invalid armory handover record.' });
        return;
      }
      await insertArmoryHandoverRecord(req.user!.uid, handover);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/ops/armory/handovers error:', error);
      res.status(500).json({ error: 'Unable to save armory handover.' });
    }
  });

  // Provide Google Maps JS API key to authenticated clients if not bundled at build time
  app.get('/api/maps/client-config', requireAuth, (_req: AuthRequest, res) => {
    const apiKey = getGoogleMapsApiKey();
    res.json({ apiKey });
  });

  // Server-side forward geocoding proxy using Geocoding API v4
  app.post('/api/maps/geocode', requireAuth, async (req: AuthRequest, res) => {
    try {
      const apiKey = getGoogleMapsApiKey();
      if (!apiKey) {
        res.status(503).json({ error: 'Google Maps API key is not configured.' });
        return;
      }

      const { address } = req.body as { address?: string };
      const cleanAddress = (address || '').trim();
      if (!cleanAddress || cleanAddress.length > 300) {
        res.status(400).json({ error: 'Please provide a valid address to locate.' });
        return;
      }

      const endpoint = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(
        cleanAddress
      )}`;
      const apiRes = await fetch(endpoint, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'results.placeId,results.location,results.formattedAddress,results.viewport',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });

      const payload = (await apiRes.json().catch(() => ({}))) as {
        error?: { status?: string; message?: string };
        results?: Array<{
          placeId?: string;
          formattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
          viewport?: {
            low?: { latitude?: number; longitude?: number };
            high?: { latitude?: number; longitude?: number };
          };
        }>;
      };

      if (apiRes.status === 429 || payload.error?.status === 'RESOURCE_EXHAUSTED') {
        res.status(429).json({
          error: payload.error?.message || 'Google Maps Platform quota exceeded.',
          quotaExceeded: true,
        });
        return;
      }

      if (!apiRes.ok) {
        res.status(apiRes.status).json({
          error: payload.error?.message || 'Unable to geocode address.',
        });
        return;
      }

      const mapped = (payload.results ?? [])
        .filter(
          (item) =>
            typeof item.location?.latitude === 'number' &&
            typeof item.location?.longitude === 'number'
        )
        .map((item) => ({
          placeId: item.placeId,
          formattedAddress: item.formattedAddress || cleanAddress,
          latitude: item.location!.latitude!,
          longitude: item.location!.longitude!,
          viewport: item.viewport,
        }));

      res.json({ results: mapped });
    } catch (error) {
      console.error('POST /api/maps/geocode error:', error);
      res.status(500).json({ error: 'Unable to locate address right now.' });
    }
  });

  // Server-side reverse geocoding proxy using Geocoding API v4
  app.post(
    '/api/maps/reverse-geocode',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const apiKey = getGoogleMapsApiKey();
        if (!apiKey) {
          res.status(503).json({ error: 'Google Maps API key is not configured.' });
          return;
        }

        const { latitude, longitude } = req.body as {
          latitude?: number;
          longitude?: number;
        };
        if (
          typeof latitude !== 'number' ||
          !Number.isFinite(latitude) ||
          typeof longitude !== 'number' ||
          !Number.isFinite(longitude)
        ) {
          res.status(400).json({ error: 'Valid latitude and longitude are required.' });
          return;
        }

        const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
        url.searchParams.append('location.latitude', String(latitude));
        url.searchParams.append('location.longitude', String(longitude));
        url.searchParams.append('languageCode', 'en');

        const apiRes = await fetch(url.toString(), {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask':
              'results.placeId,results.formattedAddress,results.location',
            'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
          },
        });

        const payload = (await apiRes.json().catch(() => ({}))) as {
          error?: { status?: string; message?: string };
          results?: Array<{
            placeId?: string;
            formattedAddress?: string;
            location?: { latitude?: number; longitude?: number };
          }>;
        };

        if (apiRes.status === 429 || payload.error?.status === 'RESOURCE_EXHAUSTED') {
          res.status(429).json({
            error: payload.error?.message || 'Google Maps Platform quota exceeded.',
            quotaExceeded: true,
          });
          return;
        }

        if (!apiRes.ok) {
          res.status(apiRes.status).json({
            error: payload.error?.message || 'Unable to reverse geocode coordinates.',
          });
          return;
        }

        const first = payload.results?.[0];
        res.json({
          placeId: first?.placeId,
          formattedAddress: first?.formattedAddress || '',
          latitude: first?.location?.latitude ?? latitude,
          longitude: first?.location?.longitude ?? longitude,
        });
      } catch (error) {
        console.error('POST /api/maps/reverse-geocode error:', error);
        res.status(500).json({ error: 'Unable to resolve street address right now.' });
      }
    }
  );

  // Google Maps Grounding via Gemini (gemini-4-hydrogen + googleMaps tool)
  app.post('/api/maps/grounding', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const {
        siteId,
        siteName,
        address,
        latitude,
        longitude,
        queryType,
      } = req.body as {
        siteId?: string;
        siteName?: string;
        address?: string;
        latitude?: number;
        longitude?: number;
        queryType?: 'site_intelligence' | 'verify_location';
      };

      const cleanAddress = (address || '').trim();
      const cleanName = (siteName || 'Monitored Facility').trim();
      if (!cleanAddress || cleanAddress.length > 240) {
        res.status(400).json({ error: 'Please provide a valid site address.' });
        return;
      }

      const hasCoords =
        typeof latitude === 'number' &&
        Number.isFinite(latitude) &&
        typeof longitude === 'number' &&
        Number.isFinite(longitude);

      const prompt =
        queryType === 'verify_location'
          ? `Verify the location and surrounding street context for "${cleanName}" at "${cleanAddress}". Identify nearby major intersections, transit or access corridors, and closest emergency services (hospital/urgent care, police station, fire station) in a concise security-dispatch briefing.`
          : `Provide a concise security-operations area intelligence briefing for facility "${cleanName}" located at "${cleanAddress}". List the nearest emergency responders (hospital emergency department, police precinct, fire station), primary road access corridors, and notable neighboring landmarks relevant to patrol dispatch and emergency routing.`;

      const ai = getGenAIClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleMaps: {} }],
          ...(hasCoords
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: {
                      latitude: latitude!,
                      longitude: longitude!,
                    },
                  },
                },
              }
            : {}),
        },
      });

      const summary = (response.text || '').trim() || 'No area briefing returned for this location.';
      const rawChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

      const seenUris = new Set<string>();
      const places: MapsPlaceLink[] = [];

      for (const chunk of rawChunks) {
        const mapsData = (chunk as {
          maps?: {
            uri?: string;
            title?: string;
            placeId?: string;
            placeAnswerSources?: {
              reviewSnippets?: Array<{ uri?: string; title?: string; content?: string }>;
            };
          };
        }).maps;

        if (mapsData?.uri && !seenUris.has(mapsData.uri)) {
          seenUris.add(mapsData.uri);
          const snippets =
            mapsData.placeAnswerSources?.reviewSnippets
              ?.map((s) => s.content || s.title || '')
              .filter(Boolean)
              .slice(0, 2) ?? [];

          places.push({
            title: mapsData.title || 'Google Maps Location',
            uri: mapsData.uri,
            ...(mapsData.placeId ? { placeId: mapsData.placeId } : {}),
            ...(snippets.length > 0 ? { snippets } : {}),
          });
        }

        const reviewSnippets =
          mapsData?.placeAnswerSources?.reviewSnippets ?? [];
        for (const snippet of reviewSnippets) {
          if (snippet.uri && !seenUris.has(snippet.uri)) {
            seenUris.add(snippet.uri);
            places.push({
              title: snippet.title || 'Google Maps Review Source',
              uri: snippet.uri,
            });
          }
        }

        if (places.length >= 12) break;
      }

      const boundedPlaces = places.slice(0, 12);
      const boundedSummary = summary.slice(0, 7900);

      if (siteId && queryType !== 'verify_location') {
        await saveMapsBriefingRecord(uid, {
          siteId,
          siteName: cleanName.slice(0, 120),
          address: cleanAddress,
          latitude: hasCoords ? latitude : undefined,
          longitude: hasCoords ? longitude : undefined,
          summary: boundedSummary,
          places: boundedPlaces,
        });
      }

      res.json({
        siteId: siteId || '',
        siteName: cleanName,
        address: cleanAddress,
        ...(hasCoords ? { latitude, longitude } : {}),
        summary: boundedSummary,
        places: boundedPlaces,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error('POST /api/maps/grounding error:', error);
      res.status(500).json({
        error: 'Unable to fetch Google Maps grounding intelligence right now.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Watchpost server listening on port ${PORT}`);
    startAlertChecks();
  });
}


// Store one escalation per alert in the existing site activity history.
function startAlertChecks() {
  const checks: Array<() => Promise<void>> = [];
  if (process.env.WATCHPOST_ALERT_ESCALATION === 'true') checks.push(recordOverdueCriticalAlerts);
  if (process.env.WATCHPOST_ROSTER_ALERTS === 'true') checks.push(recordRosterNoShows);
  if (process.env.WATCHPOST_PATROL_ALERTS === 'true') checks.push(recordOverduePatrolCheckpoints);
  if (!checks.length || process.env.VITE_DEMO_MODE === 'true') return;

  let running = false;
  const check = async () => {
    if (running) return;
    running = true;
    try {
      const results = await Promise.allSettled(checks.map(run => run()));
      for (const result of results) {
        if (result.status === 'rejected') console.error('Watchpost alert check failed:', result.reason);
      }
    } catch (error) {
      console.error('Watchpost alert check failed:', error);
    } finally {
      running = false;
    }
  };
  void check();
  setInterval(() => void check(), 30_000).unref();
}

function respondToAttendanceError(error: unknown, res: import('express').Response) {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('access denied') || message.includes('does not permit')) {
    res.status(403).json({ error: 'You are not authorised to use this site roster.' });
    return;
  }
  console.error('Roster attendance request failed:', error);
  res.status(503).json({ error: 'Roster temporarily unavailable. Try again.' });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
