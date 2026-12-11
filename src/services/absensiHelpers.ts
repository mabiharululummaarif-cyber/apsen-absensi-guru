import { toMillis } from './accountStatusHelpers';

export const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;

export const MAX_ABSEN_GPS_ACCURACY_METER = 25;
export const ABSEN_GPS_TIMEOUT_MS = 15000;
export const ABSEN_GPS_SETTLE_MS = 1500;
export const EARTH_RADIUS_METERS = 6371000;

export const ABSEN_CHECKING_LOCATION_MESSAGE = 'Mengecek lokasi...';
export const ABSEN_LOCATION_MATCHED_MESSAGE =
  'Lokasi sesuai. Silakan lanjutkan absensi.';
export const ABSEN_OUTSIDE_RADIUS_MESSAGE =
  'Anda berada di luar area ceklok. Silakan mendekat ke titik absensi di depan kantor.';
export const ABSEN_GPS_INACCURATE_MESSAGE =
  'Lokasi belum cukup akurat. Silakan aktifkan GPS dan coba kembali di area terbuka.';
export const ABSEN_LOCATION_PERMISSION_DENIED_MESSAGE =
  'Izin akses lokasi diperlukan untuk melakukan absensi. Silakan aktifkan izin lokasi.';
export const ABSEN_SCHOOL_LOCATION_NOT_CONFIGURED_MESSAGE =
  'Lokasi ceklok belum diatur oleh admin. Absensi belum dapat dilakukan.';

export interface AbsenLokasiRecord {
  lat: number;
  lng: number;
  akurasiMeter: number;
}

export interface AbsenDatangRecord {
  id: string;
  uid: string;
  namaLengkap: string;
  email: string;
  tanggal: string;
  waktuDatang?: unknown;
  waktuPulang?: unknown;
  lokasiDatang?: AbsenLokasiRecord;
  lokasiPulang?: AbsenLokasiRecord;
}

export function formatWitaDateKey(value: Date | number = new Date()): string {
  const baseMs = value instanceof Date ? value.getTime() : value;
  const witaDate = new Date(baseMs + WITA_OFFSET_MS);
  const year = witaDate.getUTCFullYear();
  const month = String(witaDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(witaDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatWitaTanggalLengkap(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatWitaJamMenit(value: unknown): string {
  const ms = toMillis(value);
  if (!ms) return '';
  const witaDate = new Date(ms + WITA_OFFSET_MS);
  const hours = String(witaDate.getUTCHours()).padStart(2, '0');
  const minutes = String(witaDate.getUTCMinutes()).padStart(2, '0');
  return `${hours}.${minutes} WITA`;
}

export function buildAbsenDocId(uid: string, tanggal: string): string {
  return `${uid}_${tanggal}`;
}

export function extractAbsenLokasi(raw: unknown): AbsenLokasiRecord | undefined {
  if (typeof raw !== 'object' || raw === null) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const lat = obj.lat;
  const lng = obj.lng;
  const akurasiMeter = obj.akurasiMeter;

  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    typeof lng !== 'number' ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180 ||
    typeof akurasiMeter !== 'number' ||
    !Number.isFinite(akurasiMeter) ||
    akurasiMeter < 0
  ) {
    return undefined;
  }

  return { lat, lng, akurasiMeter };
}

export function mapAbsenSnapshotData(
  id: string,
  data: Record<string, unknown>,
): AbsenDatangRecord {
  const lokasiDatang = extractAbsenLokasi(data.lokasiDatang);
  const lokasiPulang = extractAbsenLokasi(data.lokasiPulang);

  return {
    id,
    uid: typeof data.uid === 'string' ? data.uid : '',
    namaLengkap: typeof data.namaLengkap === 'string' ? data.namaLengkap : '',
    email: typeof data.email === 'string' ? data.email : '',
    tanggal: typeof data.tanggal === 'string' ? data.tanggal : '',
    waktuDatang: data.waktuDatang,
    waktuPulang: data.waktuPulang,
    ...(lokasiDatang ? { lokasiDatang } : {}),
    ...(lokasiPulang ? { lokasiPulang } : {}),
  };
}

export function buildAbsenDocSignature(
  record: AbsenDatangRecord | null,
): string {
  if (!record) return 'none';
  return `${record.id}:${toMillis(record.waktuDatang)}:${toMillis(record.waktuPulang)}`;
}

export const ABSENSI_LOG_REASON_MIN_LENGTH = 3;
export const ABSENSI_LOG_REASON_MAX_LENGTH = 500;

export type AbsensiCorrectionType = 'hapus_jam_pulang' | 'hapus_absen';

export interface AbsensiLogRecord {
  id: string;
  absenId: string;
  targetUid: string;
  targetName: string;
  targetEmail: string;
  tanggal: string;
  jenis: AbsensiCorrectionType;
  waktuDatangAsal?: unknown;
  waktuPulangAsal?: unknown;
  alasan: string;
  dikoreksiOlehUid: string;
  dikoreksiOlehEmail: string;
  dikoreksiPada?: unknown;
}

export function buildAbsensiLogId(
  absenId: string,
  jenis: AbsensiCorrectionType,
  timestampValue: unknown,
): string {
  const millis = toMillis(timestampValue);
  if (!millis) {
    throw new Error('Timestamp asal tidak valid untuk membuat ID log koreksi.');
  }
  return jenis === 'hapus_jam_pulang'
    ? `${absenId}_p_${millis}`
    : `${absenId}_d_${millis}`;
}

export function validateAbsensiCorrectionReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < ABSENSI_LOG_REASON_MIN_LENGTH) {
    return `Alasan koreksi wajib diisi minimal ${ABSENSI_LOG_REASON_MIN_LENGTH} karakter.`;
  }
  if (trimmed.length > ABSENSI_LOG_REASON_MAX_LENGTH) {
    return `Alasan koreksi maksimal ${ABSENSI_LOG_REASON_MAX_LENGTH} karakter.`;
  }
  return '';
}

export function getAbsensiCorrectionLabel(jenis: AbsensiCorrectionType): string {
  return jenis === 'hapus_jam_pulang'
    ? 'Hapus jam pulang'
    : 'Hapus absen hari ini';
}

export function mapAbsensiLogSnapshotData(
  id: string,
  data: Record<string, unknown>,
): AbsensiLogRecord {
  const rawJenis =
    data.jenis === 'hapus_jam_pulang' ? 'hapus_jam_pulang' : 'hapus_absen';
  return {
    id,
    absenId: typeof data.absenId === 'string' ? data.absenId : '',
    targetUid: typeof data.targetUid === 'string' ? data.targetUid : '',
    targetName: typeof data.targetName === 'string' ? data.targetName : '',
    targetEmail: typeof data.targetEmail === 'string' ? data.targetEmail : '',
    tanggal: typeof data.tanggal === 'string' ? data.tanggal : '',
    jenis: rawJenis,
    waktuDatangAsal: data.waktuDatangAsal,
    waktuPulangAsal: data.waktuPulangAsal ?? null,
    alasan: typeof data.alasan === 'string' ? data.alasan : '',
    dikoreksiOlehUid:
      typeof data.dikoreksiOlehUid === 'string' ? data.dikoreksiOlehUid : '',
    dikoreksiOlehEmail:
      typeof data.dikoreksiOlehEmail === 'string'
        ? data.dikoreksiOlehEmail
        : '',
    dikoreksiPada: data.dikoreksiPada,
  };
}

export function calculateEquirectangularDistanceMeters(
  userLat: number,
  userLng: number,
  schoolLat: number,
  schoolLng: number,
): number {
  const degToRad = (deg: number) => deg * 0.017453292519943295;
  const schoolLatRad = degToRad(schoolLat);
  const cosLat =
    1.0 -
    (schoolLatRad * schoolLatRad) / 2.0 +
    (schoolLatRad * schoolLatRad * schoolLatRad * schoolLatRad) / 24.0 -
    (schoolLatRad *
      schoolLatRad *
      schoolLatRad *
      schoolLatRad *
      schoolLatRad *
      schoolLatRad) /
      720.0;
  const dx = EARTH_RADIUS_METERS * degToRad(userLng - schoolLng) * cosLat;
  const dy = EARTH_RADIUS_METERS * degToRad(userLat - schoolLat);
  return Math.sqrt(dx * dx + dy * dy);
}

export type AbsenLocationCheckResult =
  | {
      ok: true;
      distanceMeter: number;
      message: string;
      lokasi: AbsenLokasiRecord;
    }
  | {
      ok: false;
      message: string;
      distanceMeter?: number;
    };

export function evaluateAbsenLocationCheck(params: {
  userLat: number;
  userLng: number;
  akurasiMeter: number;
  schoolLat: number;
  schoolLng: number;
  radiusMeter: number;
}): AbsenLocationCheckResult {
  const { userLat, userLng, akurasiMeter, schoolLat, schoolLng, radiusMeter } =
    params;

  if (
    !Number.isFinite(userLat) ||
    userLat < -90 ||
    userLat > 90 ||
    !Number.isFinite(userLng) ||
    userLng < -180 ||
    userLng > 180
  ) {
    return {
      ok: false,
      message: ABSEN_GPS_INACCURATE_MESSAGE,
    };
  }

  if (
    !Number.isFinite(akurasiMeter) ||
    akurasiMeter < 0 ||
    akurasiMeter > MAX_ABSEN_GPS_ACCURACY_METER
  ) {
    return {
      ok: false,
      message: ABSEN_GPS_INACCURATE_MESSAGE,
    };
  }

  const distanceMeter = calculateEquirectangularDistanceMeters(
    userLat,
    userLng,
    schoolLat,
    schoolLng,
  );

  if (!Number.isFinite(distanceMeter) || distanceMeter > radiusMeter) {
    return {
      ok: false,
      distanceMeter,
      message: ABSEN_OUTSIDE_RADIUS_MESSAGE,
    };
  }

  return {
    ok: true,
    distanceMeter,
    message: ABSEN_LOCATION_MATCHED_MESSAGE,
    lokasi: {
      lat: userLat,
      lng: userLng,
      akurasiMeter,
    },
  };
}

export function mapAbsenGeolocationErrorMessage(code?: number): string {
  if (code === 1) {
    return ABSEN_LOCATION_PERMISSION_DENIED_MESSAGE;
  }
  return ABSEN_GPS_INACCURATE_MESSAGE;
}

export class AbsenLocationCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AbsenLocationCheckError';
  }
}

export interface GeolocationPositionLike {
  coords: {
    latitude: number;
    longitude: number;
    accuracy: number;
  };
}

export interface GeolocationErrorLike {
  code?: number;
}

export interface GeolocationLike {
  watchPosition: (
    successCallback: (position: GeolocationPositionLike) => void,
    errorCallback?: (error: GeolocationErrorLike) => void,
    options?: {
      enableHighAccuracy?: boolean;
      maximumAge?: number;
      timeout?: number;
    },
  ) => number;
  clearWatch: (watchId: number) => void;
}

export interface SampleGpsPositionOptions {
  geolocation?: GeolocationLike | null;
  timeoutMs?: number;
  settleMs?: number;
  maxAccuracyMeter?: number;
  onPermissionDeniedMessage?: string;
  onUnavailableMessage?: string;
  onInaccurateOrTimeoutMessage?: string;
}

function isValidAbsenGpsReading(
  lat: number,
  lng: number,
  akurasiMeter: number,
  maxAccuracyMeter: number,
): boolean {
  return (
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180 &&
    Number.isFinite(akurasiMeter) &&
    akurasiMeter >= 0 &&
    akurasiMeter <= maxAccuracyMeter
  );
}

/**
 * Mengambil lokasi GPS berulang dengan watchPosition sampai memperoleh
 * pembacaan terbaik dengan akurasi <= maxAccuracyMeter (bawaan 25 meter)
 * atau hingga batas timeout (bawaan 15 detik).
 * Selalu memanggil clearWatch saat berhasil, gagal, maupun timeout.
 */
export function sampleGpsPositionWithWatch(
  options: SampleGpsPositionOptions = {},
): Promise<AbsenLokasiRecord> {
  const geolocation =
    options.geolocation !== undefined
      ? options.geolocation
      : typeof navigator !== 'undefined' && 'geolocation' in navigator
        ? (navigator.geolocation as GeolocationLike)
        : null;
  const timeoutMs = options.timeoutMs ?? ABSEN_GPS_TIMEOUT_MS;
  const settleMs = options.settleMs ?? ABSEN_GPS_SETTLE_MS;
  const maxAccuracyMeter =
    options.maxAccuracyMeter ?? MAX_ABSEN_GPS_ACCURACY_METER;
  const permissionDeniedMessage =
    options.onPermissionDeniedMessage ??
    ABSEN_LOCATION_PERMISSION_DENIED_MESSAGE;
  const inaccurateOrTimeoutMessage =
    options.onInaccurateOrTimeoutMessage ?? ABSEN_GPS_INACCURATE_MESSAGE;

  return new Promise((resolve, reject) => {
    if (
      !geolocation ||
      typeof geolocation.watchPosition !== 'function' ||
      typeof geolocation.clearWatch !== 'function'
    ) {
      reject(new AbsenLocationCheckError(inaccurateOrTimeoutMessage));
      return;
    }

    let settled = false;
    let watchId: number | null = null;
    let overallTimer: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let bestValidReading: AbsenLokasiRecord | null = null;

    const cleanup = () => {
      if (overallTimer !== null) {
        clearTimeout(overallTimer);
        overallTimer = null;
      }
      if (settleTimer !== null) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      if (watchId !== null) {
        const activeWatchId = watchId;
        watchId = null;
        try {
          geolocation.clearWatch(activeWatchId);
        } catch {
          // Abaikan error pembersihan watchId
        }
      }
    };

    const finishSuccess = (reading: AbsenLokasiRecord) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(reading);
    };

    const finishError = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new AbsenLocationCheckError(message));
    };

    overallTimer = setTimeout(() => {
      if (bestValidReading) {
        finishSuccess(bestValidReading);
        return;
      }
      finishError(inaccurateOrTimeoutMessage);
    }, timeoutMs);

    try {
      const startedWatchId = geolocation.watchPosition(
        (position) => {
          if (settled) return;

          const lat = position?.coords?.latitude ?? Number.NaN;
          const lng = position?.coords?.longitude ?? Number.NaN;
          const akurasiMeter = position?.coords?.accuracy ?? Number.NaN;

          // Abaikan pembacaan tidak valid atau akurasi melebihi batas maksimal
          if (
            !isValidAbsenGpsReading(lat, lng, akurasiMeter, maxAccuracyMeter)
          ) {
            return;
          }

          if (
            !bestValidReading ||
            akurasiMeter < bestValidReading.akurasiMeter
          ) {
            bestValidReading = {
              lat,
              lng,
              akurasiMeter,
            };
          }

          if (settleMs <= 0) {
            finishSuccess(bestValidReading);
            return;
          }

          if (settleTimer === null) {
            settleTimer = setTimeout(() => {
              if (bestValidReading) {
                finishSuccess(bestValidReading);
              }
            }, settleMs);
          }
        },
        (geoError) => {
          if (settled) return;

          if (geoError?.code === 1) {
            finishError(permissionDeniedMessage);
            return;
          }

          if (bestValidReading) {
            finishSuccess(bestValidReading);
            return;
          }

          if (geoError?.code === 2 && options.onUnavailableMessage) {
            finishError(options.onUnavailableMessage);
            return;
          }

          if (geoError?.code === 3 && options.onInaccurateOrTimeoutMessage) {
            finishError(options.onInaccurateOrTimeoutMessage);
            return;
          }

          finishError(
            options.onInaccurateOrTimeoutMessage ??
              mapAbsenGeolocationErrorMessage(geoError?.code),
          );
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
        },
      );

      watchId = startedWatchId;
      if (settled) {
        cleanup();
      }
    } catch {
      finishError(inaccurateOrTimeoutMessage);
    }
  });
}

export async function verifyTeacherLocationWithDeps(deps: {
  fetchSchoolLocation: () => Promise<{
    lat: number;
    lng: number;
    radiusMeter: number;
  } | null>;
  sampleGpsOptions?: SampleGpsPositionOptions;
}): Promise<AbsenLokasiRecord> {
  const schoolLocation = await deps.fetchSchoolLocation();
  if (!schoolLocation) {
    throw new AbsenLocationCheckError(
      ABSEN_SCHOOL_LOCATION_NOT_CONFIGURED_MESSAGE,
    );
  }

  const teacherCoords = await sampleGpsPositionWithWatch(deps.sampleGpsOptions);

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

