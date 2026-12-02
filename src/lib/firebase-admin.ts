import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

// Service-account key from env vars when set (e.g. on Vercel), otherwise Application Default Credentials.
function credential() {
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');
  return clientEmail && privateKey ? cert({ projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, clientEmail, privateKey }) : applicationDefault();
}

// Imported only by Node route handlers. Never expose ADC to browser bundles.
export function adminServices() {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error('Server Firebase project is not configured.');
  if (process.env.NODE_ENV === 'production' && (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST)) throw new Error('Emulators are forbidden in production.');
  const app = getApps().find(a => a.name === 'preference-server') ?? initializeApp({ projectId, ...(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST ? {} : { credential: credential() }) }, 'preference-server');
  return { db: getFirestore(app), auth: getAuth(app), appCheck: getAppCheck(app) };
}
