import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  bootstrapWorkspaceForUser,
  deleteWeeklyRosterEntry,
  findCheckpointByCode,
  findGuardByCardUid,
  insertActivityLogRecord,
  insertIncidentRecord,
  loadWeeklyRosterForUser,
  loadWorkspaceForUser,
  saveMapsBriefingRecord,
  updateIncidentRecordStatus,
  upsertCheckpointRecord,
  upsertGuardRecord,
  upsertPushAlertRecord,
  upsertSensorRecord,
  upsertShiftRecord,
  upsertSiteRecord,
  upsertWeeklyRosterEntry,
  type WorkspacePayload,
} from './src/db/operations.ts';
import { CheckpointStatus, GuardStatus } from './src/types.ts';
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
  WeeklyRosterEntry,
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Load persisted Cloud SQL workspace for the authenticated user
  app.get('/api/ops/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const workspace = await loadWorkspaceForUser(uid);
      if (!workspace) {
        res.json({ empty: true });
        return;
      }
      // Loaded separately so a not-yet-migrated weekly_roster table
      // degrades to an empty list instead of failing the whole response.
      const weeklyRosterEntries = await loadWeeklyRosterForUser(uid);
      res.json({
        empty: false,
        workspace: { ...workspace, weeklyRoster: weeklyRosterEntries },
      });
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

  // Persist checkpoint scan + activity log
  app.post('/api/ops/checkpoints/scan', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { checkpoint, activityEntry } = req.body as {
        checkpoint?: Checkpoint;
        activityEntry?: ActivityLogEntry;
      };
      if (!checkpoint || !checkpoint.id) {
        res.status(400).json({ error: 'Invalid checkpoint payload.' });
        return;
      }
      await upsertCheckpointRecord(uid, checkpoint);
      if (activityEntry) {
        await insertActivityLogRecord(uid, activityEntry);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/ops/checkpoints/scan error:', error);
      res.status(500).json({ error: 'Unable to record checkpoint scan.' });
    }
  });

  // Ingest a checkpoint scan reported by a real physical tap/NFC reader or
  // controller (ESP32 node, Wiegand+controller bridge, PoE reader, etc).
  // Not part of the browser app's own auth model: readers can't do an
  // interactive Firebase sign-in, so this is gated by a single shared
  // secret instead (see getDeviceIngestKey's caveats above). The caller
  // supplies which workspace (`uid`) owns the reader, the checkpoint's
  // printed code, and the UID of the card that was tapped.
  app.post('/api/devices/checkpoint-scan', async (req, res) => {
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
      if (!presentedKey || presentedKey !== configuredKey) {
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
        status: CheckpointStatus.VERIFIED,
      };

      const updatedGuard: Guard =
        guard.status === GuardStatus.OFF_DUTY
          ? guard
          : {
              ...guard,
              lastCheckInSecAgo: 0,
              status: guard.routeId ? GuardStatus.ON_PATROL : GuardStatus.STATIONARY,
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
      if (!shift || !shift.id) {
        res.status(400).json({ error: 'Invalid shift payload.' });
        return;
      }
      await upsertShiftRecord(uid, shift);
      if (guard) {
        await upsertGuardRecord(uid, guard);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('PATCH /api/ops/shifts error:', error);
      res.status(500).json({ error: 'Unable to update shift.' });
    }
  });

  // Create/update a weekly-roster entry (planned post for a day of the week)
  app.patch('/api/ops/weekly-roster', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { entry } = req.body as { entry?: WeeklyRosterEntry };
      if (!entry || !entry.id) {
        res.status(400).json({ error: 'Invalid weekly roster entry payload.' });
        return;
      }
      await upsertWeeklyRosterEntry(uid, entry);
      res.json({ ok: true });
    } catch (error) {
      console.error('PATCH /api/ops/weekly-roster error:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Unable to update weekly roster entry.',
      });
    }
  });

  // Remove a weekly-roster entry
  app.delete('/api/ops/weekly-roster/:entryId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { entryId } = req.params;
      await deleteWeeklyRosterEntry(uid, entryId);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/ops/weekly-roster error:', error);
      res.status(500).json({ error: 'Unable to delete weekly roster entry.' });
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
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
