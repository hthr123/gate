import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { MapsPlaceLink, SiteMapsBriefing } from '../types';
import { isDemoPreviewEnabled } from './demo-mode';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

const isDemoPreview = isDemoPreviewEnabled(
  import.meta.env.VITE_DEMO_MODE,
  typeof window === 'undefined' ? undefined : window.location.hostname
);

if (!isDemoPreview) {
  void testConnection();
}

export interface UserWorkspacePrefs {
  uid: string;
  activeSiteId: string;
  isDark: boolean;
  autoSensorSim: boolean;
}

function sanitizeId(value: string, maxLen: number): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, maxLen);
  return cleaned || 'northgate';
}

export async function ensureUserDocuments(
  user: User,
  defaults: { activeSiteId: string; isDark: boolean; autoSensorSim: boolean }
) {
  const userPath = `users/${user.uid}`;
  const profilePath = `users/${user.uid}/private/profile`;
  const userRef = doc(db, 'users', user.uid);
  const profileRef = doc(db, 'users', user.uid, 'private', 'profile');

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        activeSiteId: sanitizeId(defaults.activeSiteId, 64),
        isDark: Boolean(defaults.isDark),
        autoSensorSim: Boolean(defaults.autoSensorSim),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  try {
    const profileSnap = await getDoc(profileRef);
    const email = (user.email || 'operator@watchpost.local').slice(0, 254);
    const displayName = (
      user.displayName ||
      user.email?.split('@')[0] ||
      'Dispatch Operator'
    ).slice(0, 120);

    if (!profileSnap.exists()) {
      await setDoc(profileRef, {
        uid: user.uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function saveUserWorkspacePrefs(
  uid: string,
  updates: {
    activeSiteId?: string;
    isDark?: boolean;
    autoSensorSim?: boolean;
  }
) {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.activeSiteId !== undefined) {
      payload.activeSiteId = sanitizeId(updates.activeSiteId, 64);
    }
    if (updates.isDark !== undefined) {
      payload.isDark = Boolean(updates.isDark);
    }
    if (updates.autoSensorSim !== undefined) {
      payload.autoSensorSim = Boolean(updates.autoSensorSim);
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserWorkspacePrefs(
  uid: string,
  onData: (prefs: UserWorkspacePrefs) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      if (
        typeof data.activeSiteId === 'string' &&
        typeof data.isDark === 'boolean'
      ) {
        onData({
          uid,
          activeSiteId: data.activeSiteId,
          isDark: data.isDark,
          autoSensorSim: Boolean(data.autoSensorSim),
        });
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveSiteBriefingToFirestore(
  uid: string,
  briefing: SiteMapsBriefing
) {
  const safeSiteId = sanitizeId(briefing.siteId, 64);
  const path = `users/${uid}/siteBriefings/${safeSiteId}`;
  const ref = doc(db, 'users', uid, 'siteBriefings', safeSiteId);

  const sanitizedPlaces: Array<{
    title: string;
    uri: string;
    placeId?: string;
  }> = briefing.places.slice(0, 12).map((p: MapsPlaceLink) => ({
    title: (p.title || 'Google Maps Place').slice(0, 200),
    uri: (p.uri || 'https://maps.google.com').slice(0, 500),
    ...(p.placeId ? { placeId: p.placeId.slice(0, 200) } : {}),
  }));

  const basePayload: Record<string, unknown> = {
    uid,
    siteId: safeSiteId,
    siteName: (briefing.siteName || 'Monitored Facility').slice(0, 120),
    address: (briefing.address || 'Unknown Location').slice(0, 240),
    summary: (briefing.summary || 'No summary').slice(0, 8000),
    places: sanitizedPlaces,
    updatedAt: serverTimestamp(),
  };

  if (
    typeof briefing.latitude === 'number' &&
    Number.isFinite(briefing.latitude)
  ) {
    basePayload.latitude = briefing.latitude;
  }
  if (
    typeof briefing.longitude === 'number' &&
    Number.isFinite(briefing.longitude)
  ) {
    basePayload.longitude = briefing.longitude;
  }

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        siteName: basePayload.siteName,
        address: basePayload.address,
        summary: basePayload.summary,
        places: basePayload.places,
        ...(basePayload.latitude !== undefined
          ? { latitude: basePayload.latitude }
          : {}),
        ...(basePayload.longitude !== undefined
          ? { longitude: basePayload.longitude }
          : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeSiteBriefings(
  uid: string,
  onData: (briefings: Record<string, SiteMapsBriefing>) => void
): Unsubscribe {
  const path = `users/${uid}/siteBriefings`;
  const q = query(
    collection(db, 'users', uid, 'siteBriefings'),
    where('uid', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const result: Record<string, SiteMapsBriefing> = {};
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        const updatedAt =
          d.updatedAt && typeof d.updatedAt.toDate === 'function'
            ? d.updatedAt.toDate().toISOString()
            : new Date().toISOString();

        result[d.siteId] = {
          siteId: d.siteId,
          siteName: d.siteName,
          address: d.address,
          latitude: typeof d.latitude === 'number' ? d.latitude : undefined,
          longitude: typeof d.longitude === 'number' ? d.longitude : undefined,
          summary: d.summary,
          places: Array.isArray(d.places) ? d.places : [],
          updatedAt,
        };
      });
      onData(result);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
