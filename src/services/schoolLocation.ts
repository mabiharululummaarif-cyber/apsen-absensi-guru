import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  GPS_TIMEOUT_MS,
  MAX_GPS_ACCURACY_METER,
  SCHOOL_LOCATION_COLLECTION,
  SCHOOL_LOCATION_DOC_ID,
  mapGeolocationErrorMessage,
  mapSchoolLocationSnapshotData,
  validateSchoolCoordinates,
  validateSchoolRadius,
  type CapturedGpsPosition,
  type SchoolLocationRecord,
} from './schoolLocationHelpers';

export * from './schoolLocationHelpers';

const SAVE_TIMEOUT_MS = 15000;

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

export function requestCurrentSchoolGpsLocation(): Promise<CapturedGpsPosition> {
  return new Promise((resolve, reject) => {
    if (
      typeof navigator === 'undefined' ||
      !('geolocation' in navigator) ||
      typeof navigator.geolocation?.getCurrentPosition !== 'function'
    ) {
      reject(
        new Error(
          'Perangkat atau peramban ini tidak mendukung pengambilan lokasi.',
        ),
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracyMeter = position.coords.accuracy;

        if (
          validateSchoolCoordinates(lat, lng) !== '' ||
          !Number.isFinite(accuracyMeter) ||
          accuracyMeter < 0
        ) {
          reject(
            new Error(
              'Data lokasi yang diterima belum valid. Silakan ulangi pengambilan lokasi.',
            ),
          );
          return;
        }

        resolve({
          lat,
          lng,
          accuracyMeter,
        });
      },
      (geoError) => {
        reject(new Error(mapGeolocationErrorMessage(geoError?.code)));
      },
      {
        enableHighAccuracy: true,
        timeout: GPS_TIMEOUT_MS,
        maximumAge: 0,
      },
    );
  });
}

export async function saveSchoolLocation(params: {
  lat: number;
  lng: number;
  radiusMeter: number;
  adminUid: string;
  adminEmail: string;
  capturedAccuracyMeter?: number;
}): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const coordError = validateSchoolCoordinates(params.lat, params.lng);
  if (coordError) {
    throw new Error(coordError);
  }

  if (
    typeof params.capturedAccuracyMeter === 'number' &&
    (!Number.isFinite(params.capturedAccuracyMeter) ||
      params.capturedAccuracyMeter < 0 ||
      params.capturedAccuracyMeter > MAX_GPS_ACCURACY_METER)
  ) {
    throw new Error('Akurasi kurang baik. Coba di luar ruangan lalu ulangi.');
  }

  const radiusError = validateSchoolRadius(params.radiusMeter);
  if (radiusError) {
    throw new Error(radiusError);
  }

  const trimmedEmail = params.adminEmail.trim();
  if (!params.adminUid.trim() || !trimmedEmail) {
    throw new Error('Identitas admin tidak ditemukan.');
  }

  const locationDocRef = doc(
    db,
    SCHOOL_LOCATION_COLLECTION,
    SCHOOL_LOCATION_DOC_ID,
  );

  // Simpan tepat 6 field sesuai skema /pengaturan/lokasiSekolah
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
