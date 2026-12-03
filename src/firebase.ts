import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  setPersistence,
  type UserCredential,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const customAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
const resolvedFirebaseConfig = customAuthDomain
  ? { ...firebaseConfig, authDomain: customAuthDomain }
  : firebaseConfig;

const app = initializeApp(resolvedFirebaseConfig);

function createFirestoreInstance() {
  const databaseId = firebaseConfig.firestoreDatabaseId;
  try {
    return initializeFirestore(
      app,
      typeof window !== 'undefined'
        ? { experimentalForceLongPolling: true }
        : {},
      databaseId,
    );
  } catch {
    return getFirestore(app, databaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

let persistencePromise: Promise<void> | null = null;

// Pastikan sesi login Google disimpan di browser/perangkat menggunakan browserLocalPersistence
export function ensureAuthPersistence(): Promise<void> {
  if (!persistencePromise) {
    persistencePromise = setPersistence(auth, browserLocalPersistence).catch(
      (error) => {
        persistencePromise = null;
        console.error('Gagal mengatur browserLocalPersistence:', error);
      },
    );
  }
  return persistencePromise;
}

void ensureAuthPersistence();

const REDIRECT_PENDING_STORAGE_KEY = 'apsen_google_redirect_pending';
const REDIRECT_PENDING_TTL_MS = 15 * 60 * 1000;

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

// Semua kondisi (Preview, laptop, HP, dan PWA terpasang) memakai signInWithPopup terlebih dahulu
// agar pemilihan akun Google tidak terjebak kegagalan redirect/storage partitioning di HP/PWA.
export function shouldUseRedirectAuth(): boolean {
  return false;
}

export function shouldFallbackToRedirect(error: unknown): boolean {
  if (isEmbeddedIframe()) {
    return false;
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    const code = (error as { code: string }).code;
    return (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    );
  }

  return false;
}

export function markRedirectAuthPending(): void {
  try {
    window.sessionStorage.setItem(
      REDIRECT_PENDING_STORAGE_KEY,
      String(Date.now()),
    );
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

export function hasRedirectAuthPending(): boolean {
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_PENDING_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    return (
      Number.isFinite(timestamp) &&
      Date.now() - timestamp < REDIRECT_PENDING_TTL_MS
    );
  } catch {
    return false;
  }
}

export function consumeRedirectAuthPending(): boolean {
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_PENDING_STORAGE_KEY);
    window.sessionStorage.removeItem(REDIRECT_PENDING_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    return (
      Number.isFinite(timestamp) &&
      Date.now() - timestamp < REDIRECT_PENDING_TTL_MS
    );
  } catch {
    return false;
  }
}

export interface RedirectAuthOutcome {
  result: UserCredential | null;
  error: unknown;
  wasPendingRedirect: boolean;
}

let redirectOutcomePromise: Promise<RedirectAuthOutcome> | null = null;

// Jalankan getRedirectResult hanya sekali per pemuatan halaman agar aman terhadap React StrictMode
export function getGoogleRedirectOutcomeOnce(): Promise<RedirectAuthOutcome> {
  if (!redirectOutcomePromise) {
    const wasPendingRedirect = consumeRedirectAuthPending();
    redirectOutcomePromise = ensureAuthPersistence()
      .then(() => getRedirectResult(auth))
      .then((result) => ({ result, error: null, wasPendingRedirect }))
      .catch((error) => {
        console.error('Gagal memproses hasil redirect login Google:', error);
        return { result: null, error, wasPendingRedirect };
      });
  }
  return redirectOutcomePromise;
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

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
  path: string | null,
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

async function testConnection(allowRetry = true) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => void testConnection(false), {
        once: true,
      });
    }
    return;
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (allowRetry) {
        setTimeout(() => void testConnection(false), 1500);
        return;
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
