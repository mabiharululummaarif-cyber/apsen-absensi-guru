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
  ABSEN_GPS_TIMEOUT_MS,
  buildAbsenDocId,
  evaluateAbsenLocationCheck,
  mapAbsenGeolocationErrorMessage,
  mapAbsenSnapshotData,
  type AbsenDatangRecord,
  type AbsenLokasiRecord,
} from './absensiHelpers';
import {
  SCHOOL_LOCATION_COLLECTION,
  SCHOOL_LOCATION_DOC_ID,
  mapSchoolLocationSnapshotData,
  type SchoolLocationRecord,
} from './schoolLocationHelpers';

export * from './absensiHelpers';

export type AbsenSubmitStage = 'checking_location' | 'saving';

export interface SubmitAbsenDatangParams {
  uid: string;
  namaLengkap: string;
  email: string;
  tanggal: string;
  onStageChange?: (stage: AbsenSubmitStage) => void;
}

export interface SubmitAbsenPulangParams {
  uid: string;
  tanggal: string;
  onStageChange?: (stage: AbsenSubmitStage) => void;
}

export class AbsenLocationCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AbsenLocationCheckError';
  }
}

const ABSEN_REQUEST_TIMEOUT_MS = 15000;
const ABSEN_RECOVERY_TIMEOUT_MS = 8000;
const SCHOOL_NOT_CONFIGURED_MESSAGE =
  'Lokasi sekolah belum diatur oleh admin. Hubungi admin.';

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

async function fetchSchoolLocationForAbsen(): Promise<SchoolLocationRecord> {
  const locationRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_LOCATION_DOC_ID,
  );
  const snap = await withTimeout(
    getDocFromServer(locationRef),
    ABSEN_REQUEST_TIMEOUT_MS,
  );
  if (!snap.exists()) {
    throw new AbsenLocationCheckError(SCHOOL_NOT_CONFIGURED_MESSAGE);
  }
  const mapped = mapSchoolLocationSnapshotData(
    snap.id,
    snap.data() as Record<string, unknown>,
  );
  if (!mapped) {
    throw new AbsenLocationCheckError(SCHOOL_NOT_CONFIGURED_MESSAGE);
  }
  return mapped;
}

function requestTeacherGpsPosition(): Promise<{
  lat: number;
  lng: number;
  akurasiMeter: number;
}> {
  return new Promise((resolve, reject) => {
    if (
      typeof navigator === 'undefined' ||
      !('geolocation' in navigator) ||
      typeof navigator.geolocation?.getCurrentPosition !== 'function'
    ) {
      reject(
        new AbsenLocationCheckError(
          'Lokasi belum bisa dibaca. Nyalakan GPS lalu coba lagi.',
        ),
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          akurasiMeter: position.coords.accuracy,
        });
      },
      (geoError) => {
        reject(
          new AbsenLocationCheckError(
            mapAbsenGeolocationErrorMessage(geoError?.code),
          ),
        );
      },
      {
        enableHighAccuracy: true,
        timeout: ABSEN_GPS_TIMEOUT_MS,
        maximumAge: 0,
      },
    );
  });
}

async function verifyTeacherWithinSchoolLocation(): Promise<AbsenLokasiRecord> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  // (a) Baca pengaturan/lokasiSekolah terlebih dahulu dari server
  const schoolLocation = await fetchSchoolLocationForAbsen();

  // (b) Minta lokasi perangkat dengan akurasi tinggi, timeout 20 detik, tanpa cache
  const teacherCoords = await requestTeacherGpsPosition();

  // (c) & (d) Evaluasi akurasi <= 100 m dan jarak <= radiusMeter
  const evaluation = evaluateAbsenLocationCheck({
    userLat: teacherCoords.lat,
    userLng: teacherCoords.lng,
    akurasiMeter: teacherCoords.akurasiMeter,
    schoolLat: schoolLocation.lat,
    schoolLng: schoolLocation.lng,
    radiusMeter: schoolLocation.radiusMeter,
  });

  if (!evaluation.ok) {
    throw new AbsenLocationCheckError(evaluation.message);
  }

  return evaluation.lokasi;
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
  onStageChange,
}: SubmitAbsenDatangParams): Promise<AbsenDatangRecord> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  onStageChange?.('checking_location');
  const lokasiDatang = await verifyTeacherWithinSchoolLocation();
  onStageChange?.('saving');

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
        lokasiDatang: {
          lat: lokasiDatang.lat,
          lng: lokasiDatang.lng,
          akurasiMeter: lokasiDatang.akurasiMeter,
        },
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
  onStageChange,
}: SubmitAbsenPulangParams): Promise<AbsenDatangRecord> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  onStageChange?.('checking_location');
  const lokasiPulang = await verifyTeacherWithinSchoolLocation();
  onStageChange?.('saving');

  const absenId = buildAbsenDocId(uid, tanggal);
  const absenRef = doc(db, 'absensi', absenId);

  try {
    await withTimeout(
      updateDoc(absenRef, {
        waktuPulang: serverTimestamp(),
        lokasiPulang: {
          lat: lokasiPulang.lat,
          lng: lokasiPulang.lng,
          akurasiMeter: lokasiPulang.akurasiMeter,
        },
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
