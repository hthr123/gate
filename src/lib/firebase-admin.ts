import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const isPlaceholder =
  !firebaseConfig.projectId ||
  firebaseConfig.projectId === 'remixed-project-id';

if (!isPlaceholder && !getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

export const adminAuth = getApps().length ? getAuth(getApp()) : getAuth();
