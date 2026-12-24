import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getAuth, Auth } from 'firebase-admin/auth';
import { getMessaging, Messaging } from 'firebase-admin/messaging';

let appInstance: App | null = null;
const configuredFirestoreApps = new WeakSet<App>();

interface InlineServiceAccount {
  projectId?: string;
  clientEmail: string;
  privateKey: string;
}

function normalizePrivateKey(raw: string): string {
  let key = raw.trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n');
}

function parseServiceAccountKeyEnv(): InlineServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) return null;

  const tryParseJson = (input: string): InlineServiceAccount | null => {
    try {
      const parsed = JSON.parse(input);
      const clientEmail = String(parsed?.client_email || parsed?.clientEmail || '').trim();
      const rawPrivateKey = String(parsed?.private_key || parsed?.privateKey || '').trim();
      const projectId = String(parsed?.project_id || parsed?.projectId || '').trim() || undefined;
      if (clientEmail && rawPrivateKey) {
        return {
          projectId,
          clientEmail,
          privateKey: normalizePrivateKey(rawPrivateKey),
        };
      }
    } catch {
      // Ignore invalid JSON; caller may retry base64 decoding
    }
    return null;
  };

  const direct = tryParseJson(raw);
  if (direct) return direct;

  try {
    const decoded = Buffer.from(raw, 'base64').toString('utf8');
    return tryParseJson(decoded);
  } catch {
    return null;
  }
}

function resolveInlineCredentials(): InlineServiceAccount | null {
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();

  if (clientEmail && rawPrivateKey) {
    return {
      projectId:
        process.env.FIREBASE_PROJECT_ID?.trim() ||
        process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
        undefined,
      clientEmail,
      privateKey: normalizePrivateKey(rawPrivateKey),
    };
  }

  return parseServiceAccountKeyEnv();
}

export function getFirebaseAdminApp(): App {
  const existingApps = getApps();
  if (existingApps.length > 0) {
    return existingApps[0];
  }

  const inlineCreds = resolveInlineCredentials();
  const projectId =
    inlineCreds?.projectId ||
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    'quick-ecommerce-saas-app';

  try {
    if (inlineCreds) {
      appInstance = initializeApp({
        credential: cert({
          projectId,
          clientEmail: inlineCreds.clientEmail,
          privateKey: inlineCreds.privateKey,
        }),
      });
    } else {
      // Local emulator or default credentials
      appInstance = initializeApp({
        projectId,
      });
    }
  } catch (err) {
    if (!getApps().length) {
      console.error('Firebase Admin initialization error:', err);
      throw err;
    }
    appInstance = getApps()[0];
  }

  return appInstance;
}

export function getAdminFirestore(): Firestore {
  const app = getFirebaseAdminApp();
  const db = getFirestore(app);
  if (!configuredFirestoreApps.has(app)) {
    configuredFirestoreApps.add(app);
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Firestore settings may already be locked in warm/reused runtimes
    }
  }
  return db;
}

export function getAdminAuth(): Auth {
  const app = getFirebaseAdminApp();
  return getAuth(app);
}

export function getAdminMessaging(): Messaging {
  const app = getFirebaseAdminApp();
  return getMessaging(app);
}

/**
 * Returns true if server environment has genuine Firebase Admin credentials configured
 * (`FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`, `FIREBASE_SERVICE_ACCOUNT_KEY`,
 * or `GOOGLE_APPLICATION_CREDENTIALS`) or a local Firestore emulator host running.
 */
export function hasFirebaseAdminCredentials(): boolean {
  return Boolean(
    resolveInlineCredentials() ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
    process.env.FIRESTORE_EMULATOR_HOST?.trim()
  );
}

