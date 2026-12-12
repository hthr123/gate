import { and, desc, eq, gte, lte, lt, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { registeredVehicles, vehicleMovements, vehiclePhotographs, temporaryVehicleAuthorisations, sites } from './schema.ts';

async function assertOwnedSite(ownerUid: string, siteId: string) {
  const [site] = await db.select({ siteId: sites.siteId }).from(sites).where(and(eq(sites.ownerUid, ownerUid), eq(sites.siteId, siteId))).limit(1);
  if (!site) throw new Error('Site not found in this workspace.');
}

function cleanPlate(value: string) {
  return value.trim().toUpperCase().replace(/[\s-]+/g, '');
}

export async function listRegisteredVehicles(ownerUid: string, siteId: string, search = '') {
  await assertOwnedSite(ownerUid, siteId);
  const rows = await db.select().from(registeredVehicles).where(and(
    eq(registeredVehicles.ownerUid, ownerUid),
    eq(registeredVehicles.siteId, siteId),
  )).orderBy(desc(registeredVehicles.updatedAt)).limit(500);
  const needle = cleanPlate(search);
  return needle ? rows.filter((row) =>
    row.plateNormalized.includes(needle) ||
    row.registeredOwner.toLowerCase().includes(search.trim().toLowerCase()) ||
    (row.organisation ?? '').toLowerCase().includes(search.trim().toLowerCase())
  ) : rows;
}

/** Narrow lookup payload for gatehouse operators; excludes internal notes and photo URLs. */
export async function listGatehouseVehicleMatches(ownerUid: string, siteId: string, search: string) {
  const needle = cleanPlate(search);
  if (needle.length < 2 || needle.length > 24) throw new Error('Enter at least two plate characters.');
  const rows = await listRegisteredVehicles(ownerUid, siteId, search);
  return rows.filter((row) => row.plateNormalized.includes(needle)).slice(0, 10).map((row) => ({
    id: row.id,
    plateNumber: row.plateNumber,
    make: row.make,
    model: row.model,
    colour: row.colour,
    registeredOwner: row.registeredOwner,
    organisation: row.organisation,
    authorisedDrivers: row.authorisedDrivers,
    status: row.status,
    validFrom: row.validFrom?.toISOString() ?? null,
    validUntil: row.validUntil?.toISOString() ?? null,
  }));
}

const maxPhotoBytes = 1024 * 1024;

export function decodeVehiclePhoto(value: unknown): Buffer | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > Math.ceil(maxPhotoBytes / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('Vehicle photo must be a JPEG of at most 1 MB.');
  }
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length < 4 || bytes.length > maxPhotoBytes || bytes.toString('base64') !== value ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
      bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
    throw new Error('Vehicle photo must be a JPEG of at most 1 MB.');
  }
  return bytes;
}

export async function getVehiclePhoto(ownerUid: string, siteId: string, vehicleId: number) {
  if (!Number.isSafeInteger(vehicleId) || vehicleId <= 0) return null;
  const [photo] = await db.select({ image: vehiclePhotographs.image })
    .from(vehiclePhotographs)
    .innerJoin(registeredVehicles, eq(registeredVehicles.id, vehiclePhotographs.vehicleId))
    .where(and(
      eq(registeredVehicles.id, vehicleId),
      eq(registeredVehicles.ownerUid, ownerUid),
      eq(registeredVehicles.siteId, siteId),
    )).limit(1);
  return photo?.image ?? null;
}

export async function registerVehicle(ownerUid: string, actorUid: string, siteId: string, input: {
  plateNumber: string; make: string; model: string; colour: string; registeredOwner: string;
  organisation?: string; authorisedDrivers?: string[]; photographUrl?: string; photographJpeg?: unknown;
  validFrom?: string | null; validUntil?: string | null; notes?: string;
}) {
  await assertOwnedSite(ownerUid, siteId);
  const plateNumber = input.plateNumber.trim().toUpperCase();
  const plateNormalized = cleanPlate(plateNumber);
  const required = [plateNumber, input.make, input.model, input.colour, input.registeredOwner];
  if (!ownerUid || !actorUid || !siteId || required.some((v) => typeof v !== 'string' || !v.trim() || v.length > 160) ||
      plateNormalized.length > 24 ||
      (input.organisation && input.organisation.length > 160) ||
      (input.notes && input.notes.length > 2000) ||
      (input.photographUrl && (!input.photographUrl.startsWith('https://') || input.photographUrl.length > 2048)) ||
      (input.authorisedDrivers && (!Array.isArray(input.authorisedDrivers) || input.authorisedDrivers.length > 30 || input.authorisedDrivers.some((v) => typeof v !== 'string' || !v.trim() || v.length > 160)))) {
    throw new Error('Invalid vehicle registration details.');
  }
  const validFrom = input.validFrom ? new Date(input.validFrom) : null;
  const validUntil = input.validUntil ? new Date(input.validUntil) : null;
  if ((validFrom && Number.isNaN(validFrom.getTime())) || (validUntil && Number.isNaN(validUntil.getTime())) ||
      (validFrom && validUntil && validUntil <= validFrom)) throw new Error('Invalid vehicle validity period.');

  const image = decodeVehiclePhoto(input.photographJpeg);
  return db.transaction(async tx => {
    const [vehicle] = await tx.insert(registeredVehicles).values({
      ownerUid, siteId, plateNumber, plateNormalized, make: input.make.trim(), model: input.model.trim(),
      colour: input.colour.trim(), registeredOwner: input.registeredOwner.trim(),
      organisation: input.organisation?.trim() || null,
      authorisedDrivers: (input.authorisedDrivers ?? []).map((v) => v.trim()),
      photographUrl: input.photographUrl || null, status: 'active',
      validFrom, validUntil, notes: input.notes?.trim() || null,
      createdByUid: actorUid, updatedByUid: actorUid,
    }).returning();
    if (image) {
      await tx.insert(vehiclePhotographs).values({ vehicleId: vehicle.id, image });
    }
    return vehicle;
  });
}

export async function setRegisteredVehicleStatus(ownerUid: string, actorUid: string, siteId: string, vehicleId: number, status: 'active' | 'suspended' | 'expired') {
  await assertOwnedSite(ownerUid, siteId);
  const [vehicle] = await db.update(registeredVehicles).set({
    status, updatedByUid: actorUid, updatedAt: new Date(),
  }).where(and(
    eq(registeredVehicles.id, vehicleId), eq(registeredVehicles.ownerUid, ownerUid),
    eq(registeredVehicles.siteId, siteId),
  )).returning();
  if (!vehicle) throw new Error('Vehicle not found at this site.');
  return vehicle;
}

export async function createTemporaryVehicleAuthorisation(ownerUid: string, actorUid: string, siteId: string, input: {
  plateNumber: string; driverName: string; visitorName?: string; hostPerson: string;
  purpose: string; receptionContactName: string; validUntil: string; entriesAllowed?: number;
}) {
  await assertOwnedSite(ownerUid, siteId);
  const plateNumber = input.plateNumber.trim().toUpperCase();
  const plateNormalized = cleanPlate(plateNumber);
  const validUntil = new Date(input.validUntil);
  const now = new Date();
  const entriesAllowed = input.entriesAllowed ?? 1;
  if (!plateNormalized || plateNormalized.length > 24 ||
      !input.driverName?.trim() || input.driverName.length > 160 ||
      !input.hostPerson?.trim() || input.hostPerson.length > 160 ||
      !input.purpose?.trim() || input.purpose.length > 300 ||
      !input.receptionContactName?.trim() || input.receptionContactName.length > 160 ||
      (input.visitorName && input.visitorName.length > 160) ||
      !Number.isSafeInteger(entriesAllowed) || entriesAllowed < 1 || entriesAllowed > 10 ||
      Number.isNaN(validUntil.getTime()) || validUntil <= now ||
      validUntil.getTime() > now.getTime() + 48 * 60 * 60 * 1000) {
    throw new Error('Invalid temporary vehicle authorisation. Validity may not exceed 48 hours.');
  }
  const [authorisation] = await db.insert(temporaryVehicleAuthorisations).values({
    ownerUid, siteId, plateNumber, plateNormalized, driverName: input.driverName.trim(),
    visitorName: input.visitorName?.trim() || null, hostPerson: input.hostPerson.trim(),
    purpose: input.purpose.trim(), receptionContactName: input.receptionContactName.trim(),
    approvalMethod: 'phone', approvedByUid: actorUid, status: 'active',
    validFrom: now, validUntil, entriesAllowed, entriesUsed: 0,
  }).returning();
  return authorisation;
}

export async function listTemporaryVehicleAuthorisations(ownerUid: string, siteId: string) {
  await assertOwnedSite(ownerUid, siteId);
  return db.select().from(temporaryVehicleAuthorisations).where(and(
    eq(temporaryVehicleAuthorisations.ownerUid, ownerUid),
    eq(temporaryVehicleAuthorisations.siteId, siteId),
  )).orderBy(desc(temporaryVehicleAuthorisations.createdAt)).limit(100);
}

export async function revokeTemporaryVehicleAuthorisation(ownerUid: string, siteId: string, authorisationId: number) {
  await assertOwnedSite(ownerUid, siteId);
  const [record] = await db.update(temporaryVehicleAuthorisations).set({
    status: 'revoked', updatedAt: new Date(),
  }).where(and(
    eq(temporaryVehicleAuthorisations.id, authorisationId),
    eq(temporaryVehicleAuthorisations.ownerUid, ownerUid),
    eq(temporaryVehicleAuthorisations.siteId, siteId),
    eq(temporaryVehicleAuthorisations.status, 'active'),
  )).returning();
  if (!record) throw new Error('Active temporary authorisation not found.');
  return record;
}

export async function recordVehicleMovement(ownerUid: string, actorUid: string, siteId: string, input: {
  plateNumber: string; direction: 'entry' | 'exit'; driverName: string; driverVerified?: boolean;
  visitorName?: string; hostPerson?: string; purpose?: string; notes?: string;
}) {
  await assertOwnedSite(ownerUid, siteId);
  const plateNormalized = cleanPlate(input.plateNumber);
  if (!ownerUid || !actorUid || !siteId || !plateNormalized || plateNormalized.length > 24 ||
      !['entry', 'exit'].includes(input.direction) ||
      typeof input.driverName !== 'string' || !input.driverName.trim() || input.driverName.length > 160 ||
      (input.visitorName && input.visitorName.length > 160) ||
      (input.hostPerson && input.hostPerson.length > 160) ||
      (input.purpose && input.purpose.length > 300) ||
      (input.notes && input.notes.length > 1000)) throw new Error('Invalid vehicle movement details.');

  return db.transaction(async (tx) => {
    const [vehicle] = await tx.select().from(registeredVehicles).where(and(
      eq(registeredVehicles.ownerUid, ownerUid), eq(registeredVehicles.siteId, siteId),
      eq(registeredVehicles.plateNormalized, plateNormalized),
    )).limit(1);
    const now = new Date();
    const driverListed = !!vehicle && vehicle.authorisedDrivers.length > 0;
    const driverMatches = !!vehicle && (!driverListed || vehicle.authorisedDrivers.some((name) => name.trim().toLocaleLowerCase() === input.driverName.trim().toLocaleLowerCase()));
    const driverVerified = input.direction === 'exit' || input.driverVerified === true;
    const registeredAndValid = !!vehicle && vehicle.status === 'active' &&
      (!vehicle.validFrom || vehicle.validFrom <= now) &&
      (!vehicle.validUntil || vehicle.validUntil >= now) && driverMatches && driverVerified;
    let decision: 'registered' | 'temporary_approved' | 'denied' | 'exit_recorded' =
      input.direction === 'exit' ? 'exit_recorded' : registeredAndValid ? 'registered' : 'denied';
    let authorisedByUid: string | null = null;
    let movementNotes = input.notes?.trim() || null;
    let authorised = input.direction === 'exit' || registeredAndValid;

    if (input.direction === 'entry' && !registeredAndValid && vehicle?.status !== 'suspended' && driverVerified) {
      const [candidate] = await tx.select().from(temporaryVehicleAuthorisations).where(and(
        eq(temporaryVehicleAuthorisations.ownerUid, ownerUid),
        eq(temporaryVehicleAuthorisations.siteId, siteId),
        eq(temporaryVehicleAuthorisations.plateNormalized, plateNormalized),
        eq(temporaryVehicleAuthorisations.status, 'active'),
        lte(temporaryVehicleAuthorisations.validFrom, now),
        gte(temporaryVehicleAuthorisations.validUntil, now),
        lt(temporaryVehicleAuthorisations.entriesUsed, temporaryVehicleAuthorisations.entriesAllowed),
      )).orderBy(desc(temporaryVehicleAuthorisations.createdAt)).limit(1);

      if (candidate && candidate.driverName.trim().toLocaleLowerCase() === input.driverName.trim().toLocaleLowerCase()) {
        const [claimed] = await tx.update(temporaryVehicleAuthorisations).set({
          entriesUsed: sql`${temporaryVehicleAuthorisations.entriesUsed} + 1`,
          updatedAt: now,
          status: sql`CASE WHEN ${temporaryVehicleAuthorisations.entriesUsed} + 1 >= ${temporaryVehicleAuthorisations.entriesAllowed} THEN 'used' ELSE 'active' END`,
        }).where(and(
          eq(temporaryVehicleAuthorisations.id, candidate.id),
          eq(temporaryVehicleAuthorisations.status, 'active'),
          lte(temporaryVehicleAuthorisations.validFrom, now),
          gte(temporaryVehicleAuthorisations.validUntil, now),
          lt(temporaryVehicleAuthorisations.entriesUsed, temporaryVehicleAuthorisations.entriesAllowed),
        )).returning();
        if (claimed) {
          decision = 'temporary_approved';
          authorised = true;
          authorisedByUid = claimed.approvedByUid;
          movementNotes = [movementNotes, `Reception phone approval recorded by ${claimed.receptionContactName}; temporary authorisation #${claimed.id}.`].filter(Boolean).join(' ');
        }
      }
    }

    const [movement] = await tx.insert(vehicleMovements).values({
      ownerUid, actorUid, siteId, vehicleId: vehicle?.id ?? null,
      plateNumber: input.plateNumber.trim().toUpperCase(), direction: input.direction,
      decision, driverName: input.driverName.trim(), driverVerified: input.direction === 'exit' ? false : input.driverVerified === true,
      visitorName: input.visitorName?.trim() || null, hostPerson: input.hostPerson?.trim() || null,
      purpose: input.purpose?.trim() || null, authorisedByUid, occurredAt: now,
      notes: movementNotes,
    }).returning();
    return { movement, vehicle: vehicle ?? null, authorised };
  });
}

export async function listVehicleMovements(ownerUid: string, siteId: string) {
  await assertOwnedSite(ownerUid, siteId);
  return db.select().from(vehicleMovements).where(and(
    eq(vehicleMovements.ownerUid, ownerUid), eq(vehicleMovements.siteId, siteId),
  )).orderBy(desc(vehicleMovements.occurredAt)).limit(300);
}
