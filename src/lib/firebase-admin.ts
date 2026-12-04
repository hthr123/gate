import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const projectId = firebaseConfig.projectId;
const credentialsJson = process.env.FIREBASE_ADMIN_CREDENTIALS_JSON;
let credential;

if (credentialsJson) {
  try {
    const account = JSON.parse(credentialsJson);
    if (account?.project_id !== projectId) {
      throw new Error('Service account project mismatch');
    }
    credential = cert(account);
  } catch {
    throw new Error('FIREBASE_ADMIN_CREDENTIALS_JSON must contain a valid service account for the configured Firebase project.');
  }
}

const app = getApps().length ? getApp() : initializeApp(credential ? { projectId, credential } : { projectId });
export const adminAuth = getAuth(app);
