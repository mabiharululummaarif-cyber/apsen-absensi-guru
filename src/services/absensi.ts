import {
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  buildAbsenDocId,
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

export interface SubmitAbsenPulangParams {
  uid: string;
  tanggal: string;
}

const ABSEN_REQUEST_TIMEOUT_MS = 15000;
const ABSEN_RECOVERY_TIMEOUT_MS = 8000;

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

async function resolveCommittedAbsenDoc(
  absenId: string,
  requirePulang: boolean,
): Promise<AbsenDatangRecord | null> {
  try {
    const serverRecord = await withTimeout(
      fetchAbsenDatangFromServer(absenId),
      ABSEN_REQUEST_TIMEOUT_MS,
    );
    if (
      serverRecord &&
      serverRecord.waktuDatang &&
      (!requirePulang || Boolean(serverRecord.waktuPulang))
    ) {
      return serverRecord;
    }
  } catch {
    // Lanjut cek cache SDK setelah write berhasil diakui server
  }

  try {
    const snap = await getDoc(doc(db, 'absensi', absenId));
    if (snap.exists()) {
      const mapped = mapAbsenSnapshotData(
        snap.id,
        snap.data() as Record<string, unknown>,
      );
      if (
        mapped.waktuDatang &&
        (!requirePulang || Boolean(mapped.waktuPulang))
      ) {
        return mapped;
      }
    }
  } catch {
    // Abaikan dan kembalikan null agar caller memutuskan
  }

  return null;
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

  try {
    await withTimeout(
      setDoc(absenRef, {
        uid,
        namaLengkap: namaLengkap.trim(),
        email: email.trim(),
        tanggal,
        waktuDatang: serverTimestamp(),
      }),
      ABSEN_REQUEST_TIMEOUT_MS,
    );
  } catch (writeError) {
    try {
      const existingServerRecord = await withTimeout(
        fetchAbsenDatangFromServer(absenId),
        ABSEN_RECOVERY_TIMEOUT_MS,
      );
      if (existingServerRecord?.waktuDatang) {
        return existingServerRecord;
      }
    } catch {
      // Tetap lempar error awal bila pembacaan server juga gagal
    }
    throw writeError;
  }

  const committed = await resolveCommittedAbsenDoc(absenId, false);
  if (!committed) {
    throw new Error('ABSEN_NOT_FOUND_AFTER_WRITE');
  }

  return committed;
}

export async function submitAbsenPulang({
  uid,
  tanggal,
}: SubmitAbsenPulangParams): Promise<AbsenDatangRecord> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const absenId = buildAbsenDocId(uid, tanggal);
  const absenRef = doc(db, 'absensi', absenId);

  try {
    await withTimeout(
      updateDoc(absenRef, {
        waktuPulang: serverTimestamp(),
      }),
      ABSEN_REQUEST_TIMEOUT_MS,
    );
  } catch (writeError) {
    try {
      const existingServerRecord = await withTimeout(
        fetchAbsenDatangFromServer(absenId),
        ABSEN_RECOVERY_TIMEOUT_MS,
      );
      if (existingServerRecord?.waktuPulang) {
        return existingServerRecord;
      }
    } catch {
      // Tetap lempar error awal bila pembacaan server juga gagal
    }
    throw writeError;
  }

  const committed = await resolveCommittedAbsenDoc(absenId, true);
  if (!committed || !committed.waktuPulang) {
    throw new Error('ABSEN_PULANG_NOT_FOUND_AFTER_WRITE');
  }

  return committed;
}

