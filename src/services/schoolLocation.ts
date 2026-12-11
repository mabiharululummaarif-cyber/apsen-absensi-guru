import {
  deleteDoc,
  doc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  MAX_CANDIDATE_GPS_ACCURACY_METER,
  SCHOOL_CANDIDATE_DOC_ID,
  SCHOOL_LOCATION_COLLECTION,
  SCHOOL_LOCATION_DOC_ID,
  captureSchoolGpsPositionWithWatch,
  isGpsAccuracyAcceptable,
  mapSchoolLocationCandidateSnapshotData,
  mapSchoolLocationSnapshotData,
  resetSchoolLocationWithDeps,
  validateSchoolCoordinates,
  validateSchoolRadius,
  type CapturedGpsPosition,
  type SchoolLocationCandidateRecord,
  type SchoolLocationCandidateSource,
  type SchoolLocationRecord,
} from './schoolLocationHelpers';

export * from './schoolLocationHelpers';

const SAVE_TIMEOUT_MS = 15000;

export type SaveActiveSchoolLocationParams = {
  lat: number;
  lng: number;
  radiusMeter: number;
  adminUid: string;
  adminEmail: string;
  verificationMode:
    | 'gps_akurat'
    | 'update_radius_terverifikasi'
    | 'verifikasi_manual';
  capturedAccuracyMeter?: number;
  verifiedOnSiteConfirmed?: boolean;
};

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

export function subscribeSchoolLocation(params: {
  onData: (record: SchoolLocationRecord | null) => void;
  onError: () => void;
}): () => void {
  const locationDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_LOCATION_DOC_ID,
  );

  return onSnapshot(
    locationDocRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        params.onData(null);
        return;
      }
      const mapped = mapSchoolLocationSnapshotData(
        snapshot.id,
        snapshot.data() as Record<string, unknown>,
      );
      params.onData(mapped);
    },
    () => {
      params.onError();
    },
  );
}

export function subscribeSchoolCandidateLocation(params: {
  onData: (record: SchoolLocationCandidateRecord | null) => void;
  onError?: () => void;
}): () => void {
  const candidateDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_CANDIDATE_DOC_ID,
  );

  return onSnapshot(
    candidateDocRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        params.onData(null);
        return;
      }
      const mapped = mapSchoolLocationCandidateSnapshotData(
        snapshot.id,
        snapshot.data() as Record<string, unknown>,
      );
      params.onData(mapped);
    },
    () => {
      params.onError?.();
    },
  );
}

export function requestCurrentSchoolGpsLocation(): Promise<CapturedGpsPosition> {
  return captureSchoolGpsPositionWithWatch();
}

export async function resetSchoolLocation(): Promise<void> {
  const locationDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_LOCATION_DOC_ID,
  );

  await resetSchoolLocationWithDeps({
    isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
    deleteLocationDoc: () =>
      withTimeout(deleteDoc(locationDocRef), SAVE_TIMEOUT_MS),
    verifyServerDeleted: async () => {
      const serverSnap = await withTimeout(
        getDocFromServer(locationDocRef),
        SAVE_TIMEOUT_MS,
      );
      return !serverSnap.exists();
    },
  });
}

function validateActiveSchoolLocationWrite(
  params: SaveActiveSchoolLocationParams,
): { trimmedEmail: string } {
  const coordError = validateSchoolCoordinates(params.lat, params.lng);
  if (coordError) {
    throw new Error(coordError);
  }

  if (params.verificationMode === 'gps_akurat') {
    if (
      typeof params.capturedAccuracyMeter !== 'number' ||
      !isGpsAccuracyAcceptable(params.capturedAccuracyMeter)
    ) {
      throw new Error(
        'Koordinat GPS belum cukup akurat (maksimal 25 meter) untuk disimpan.',
      );
    }
  } else if (params.verificationMode === 'verifikasi_manual') {
    if (!params.verifiedOnSiteConfirmed) {
      throw new Error(
        'Koordinat belum terverifikasi. Periksa terlebih dahulu di lokasi sekolah sebelum mengaktifkannya.',
      );
    }
  }

  const radiusError = validateSchoolRadius(params.radiusMeter);
  if (radiusError) {
    throw new Error(radiusError);
  }

  const trimmedEmail = params.adminEmail.trim();
  if (!params.adminUid.trim() || !trimmedEmail) {
    throw new Error('Identitas admin tidak ditemukan.');
  }

  return { trimmedEmail };
}

export async function saveSchoolLocation(
  params: SaveActiveSchoolLocationParams,
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const { trimmedEmail } = validateActiveSchoolLocationWrite(params);

  const locationDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_LOCATION_DOC_ID,
  );

  // Simpan tepat 6 field sesuai skema /pengaturan/lokasiSekolah agar 100% kompatibel dengan data lama
  await withTimeout(
    setDoc(locationDocRef, {
      lat: params.lat,
      lng: params.lng,
      radiusMeter: params.radiusMeter,
      diaturOlehUid: params.adminUid,
      diaturOlehEmail: trimmedEmail,
      diaturPada: serverTimestamp(),
    }),
    SAVE_TIMEOUT_MS,
  );
}

export async function saveSchoolCandidateLocation(params: {
  lat: number;
  lng: number;
  radiusMeter: number;
  sumber: SchoolLocationCandidateSource;
  akurasiMeter: number | null;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const coordError = validateSchoolCoordinates(params.lat, params.lng);
  if (coordError) {
    throw new Error(coordError);
  }

  const radiusError = validateSchoolRadius(params.radiusMeter);
  if (radiusError) {
    throw new Error(radiusError);
  }

  const normalizedAccuracy =
    params.akurasiMeter !== null &&
    Number.isFinite(params.akurasiMeter) &&
    params.akurasiMeter >= 0
      ? Math.min(params.akurasiMeter, MAX_CANDIDATE_GPS_ACCURACY_METER)
      : null;

  const trimmedEmail = params.adminEmail.trim();
  if (!params.adminUid.trim() || !trimmedEmail) {
    throw new Error('Identitas admin tidak ditemukan.');
  }

  const candidateDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_CANDIDATE_DOC_ID,
  );

  await withTimeout(
    setDoc(candidateDocRef, {
      lat: params.lat,
      lng: params.lng,
      radiusMeter: params.radiusMeter,
      statusVerifikasi: 'unverified',
      sumber: params.sumber,
      akurasiMeter: normalizedAccuracy,
      diaturOlehUid: params.adminUid,
      diaturOlehEmail: trimmedEmail,
      diaturPada: serverTimestamp(),
    }),
    SAVE_TIMEOUT_MS,
  );
}

export async function deleteSchoolCandidateLocation(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const candidateDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_CANDIDATE_DOC_ID,
  );
  await withTimeout(deleteDoc(candidateDocRef), SAVE_TIMEOUT_MS);
}

export async function promoteSchoolCandidateToActive(params: {
  lat: number;
  lng: number;
  radiusMeter: number;
  adminUid: string;
  adminEmail: string;
  verificationMode: 'gps_akurat' | 'verifikasi_manual';
  capturedAccuracyMeter?: number;
  verifiedOnSiteConfirmed?: boolean;
}): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const { trimmedEmail } = validateActiveSchoolLocationWrite(params);

  const locationDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_LOCATION_DOC_ID,
  );
  const candidateDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_CANDIDATE_DOC_ID,
  );

  const batch = writeBatch(db);
  batch.set(locationDocRef, {
    lat: params.lat,
    lng: params.lng,
    radiusMeter: params.radiusMeter,
    diaturOlehUid: params.adminUid,
    diaturOlehEmail: trimmedEmail,
    diaturPada: serverTimestamp(),
  });
  batch.delete(candidateDocRef);

  await withTimeout(batch.commit(), SAVE_TIMEOUT_MS);
}
