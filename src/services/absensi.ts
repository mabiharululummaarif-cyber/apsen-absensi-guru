import {
  doc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  buildAbsenDocId,
  extractAbsenFirebaseError,
  mapAbsenSnapshotData,
  type AbsenDatangRecord,
} from './absensiHelpers';

export * from './absensiHelpers';

export interface SubmitAbsenDatangParams {
  uid: string;
  namaLengkap: string;
  email: string;
  tanggal: string;
}

const ABSEN_REQUEST_TIMEOUT_MS = 15000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('REQUEST_TIMEOUT'));
    }, timeoutMs);

    promise
      .then((value) => {
        window.clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        window.clearTimeout(timer);
        reject(error);
      });
  });
}

export async function fetchAbsenDatangFromServer(
  absenId: string,
): Promise<AbsenDatangRecord | null> {
  const snap = await getDocFromServer(doc(db, 'absensi', absenId));
  if (!snap.exists()) return null;
  return mapAbsenSnapshotData(
    snap.id,
    snap.data() as Record<string, unknown>,
  );
}

export async function submitAbsenDatang({
  uid,
  namaLengkap,
  email,
  tanggal,
}: SubmitAbsenDatangParams): Promise<AbsenDatangRecord> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const absenId = buildAbsenDocId(uid, tanggal);
  const absenRef = doc(db, 'absensi', absenId);
  const payload = {
    uid,
    namaLengkap: namaLengkap.trim(),
    email: email.trim(),
    tanggal,
    waktuDatang: serverTimestamp(),
  };

  try {
    await withTimeout(setDoc(absenRef, payload), ABSEN_REQUEST_TIMEOUT_MS);
  } catch (error) {
    const { code, rawMessage } = extractAbsenFirebaseError(error);
    console.error('[APSEN][AbsenDatang][write] Gagal menulis dokumen absensi:', {
      path: `absensi/${absenId}`,
      code,
      message: rawMessage,
      payloadSummary: {
        uid: payload.uid,
        namaLengkapLength: payload.namaLengkap.length,
        hasEmail: Boolean(payload.email),
        tanggal: payload.tanggal,
        waktuDatangType: 'serverTimestamp',
      },
    });
    throw error;
  }

  let serverRecord: AbsenDatangRecord | null = null;
  try {
    serverRecord = await withTimeout(
      fetchAbsenDatangFromServer(absenId),
      ABSEN_REQUEST_TIMEOUT_MS,
    );
  } catch (error) {
    const { code, rawMessage } = extractAbsenFirebaseError(error);
    console.error('[APSEN][AbsenDatang][readAfterWrite] Gagal verifikasi server:', {
      path: `absensi/${absenId}`,
      code,
      message: rawMessage,
    });
    throw error;
  }

  if (!serverRecord) {
    throw new Error('ABSEN_NOT_FOUND_AFTER_WRITE');
  }

  return serverRecord;
}
