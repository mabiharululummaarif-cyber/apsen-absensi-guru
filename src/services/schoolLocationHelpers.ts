import {
  ABSEN_GPS_SETTLE_MS,
  sampleGpsPositionWithWatch,
  type SampleGpsPositionOptions,
} from './absensiHelpers';
import { toMillis } from './accountStatusHelpers';

export const SCHOOL_LOCATION_COLLECTION = 'pengaturan';
export const SCHOOL_LOCATION_DOC_ID = 'lokasiSekolah';
export const SCHOOL_CANDIDATE_DOC_ID = 'kandidatLokasiSekolah';

export const DEFAULT_RADIUS_METER = 50;
export const MIN_RADIUS_METER = 15;
export const MAX_RADIUS_METER = 500;
export const MAX_GPS_ACCURACY_METER = 25;
export const MAX_CANDIDATE_GPS_ACCURACY_METER = 100000;
export const GPS_TIMEOUT_MS = 15000;

export const SCHOOL_LOCATION_RADIUS_HELPER_MESSAGE =
  'Radius area ceklok sementara 50 meter. Guru dapat melakukan absensi selama berada dalam area yang ditentukan.';
export const SCHOOL_LOCATION_CONFIRMATION_MESSAGE =
  'Lokasi ini akan menjadi acuan absen guru. Pastikan titik yang dipilih sudah sesuai. Lanjutkan?';
export const SCHOOL_LOCATION_RESET_CONFIRMATION_MESSAGE =
  'Lokasi sekolah yang aktif saat ini akan dihapus dan statusnya menjadi belum diatur. Data absensi, riwayat absensi, dan akun guru tidak akan terhapus. Lanjutkan reset?';
export const SCHOOL_CANDIDATE_CONFIRMATION_MESSAGE =
  'Koordinat ini ditandai Belum Terverifikasi dan tidak akan mengubah titik ceklok aktif guru sampai diverifikasi. Simpan sebagai draf?';
export const POOR_GPS_ACCURACY_WARNING =
  'Akurasi GPS belum memadai (lebih dari 25 meter). Silakan aktifkan GPS dan coba kembali di area yang lebih terbuka.';

export type SchoolLocationCandidateSource = 'gps_kurang_akurat' | 'manual';
export type SchoolLocationVerificationStatus = 'verified' | 'unverified';

export interface SchoolLocationRecord {
  id: string;
  lat: number;
  lng: number;
  radiusMeter: number;
  diaturOlehUid: string;
  diaturOlehEmail: string;
  diaturPada?: unknown;
}

export interface SchoolLocationCandidateRecord {
  id: string;
  lat: number;
  lng: number;
  radiusMeter: number;
  statusVerifikasi: 'unverified';
  sumber: SchoolLocationCandidateSource;
  akurasiMeter: number | null;
  diaturOlehUid: string;
  diaturOlehEmail: string;
  diaturPada?: unknown;
}

export interface CapturedGpsPosition {
  lat: number;
  lng: number;
  accuracyMeter: number;
}

export function validateSchoolCoordinates(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return 'Koordinat lintang lokasi sekolah tidak valid (harus antara -90 sampai 90).';
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return 'Koordinat bujur lokasi sekolah tidak valid (harus antara -180 sampai 180).';
  }
  return '';
}

export function parseCoordinateInput(rawValue: string): number | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  if (!/^-?\d+(?:[.,]\d+)?$/.test(trimmed)) {
    return null;
  }
  const normalized = trimmed.replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

export function validateManualCoordinateInputs(
  latRaw: string,
  lngRaw: string,
): { ok: true; lat: number; lng: number } | { ok: false; error: string } {
  const lat = parseCoordinateInput(latRaw);
  if (lat === null) {
    return {
      ok: false,
      error: 'Latitude (lintang) wajib diisi dengan angka desimal yang valid.',
    };
  }
  const lng = parseCoordinateInput(lngRaw);
  if (lng === null) {
    return {
      ok: false,
      error: 'Longitude (bujur) wajib diisi dengan angka desimal yang valid.',
    };
  }
  const coordError = validateSchoolCoordinates(lat, lng);
  if (coordError) {
    return { ok: false, error: coordError };
  }
  return { ok: true, lat, lng };
}

export function parseRadiusMeterInput(rawValue: string): number | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

export function validateSchoolRadius(radiusMeter: number): string {
  if (!Number.isFinite(radiusMeter)) {
    return 'Radius wajib diisi dengan angka yang valid.';
  }
  if (radiusMeter < MIN_RADIUS_METER || radiusMeter > MAX_RADIUS_METER) {
    return `Radius harus antara ${MIN_RADIUS_METER} sampai ${MAX_RADIUS_METER} meter.`;
  }
  return '';
}

export function isGpsAccuracyAcceptable(accuracyMeter: number): boolean {
  return (
    Number.isFinite(accuracyMeter) &&
    accuracyMeter >= 0 &&
    accuracyMeter <= MAX_GPS_ACCURACY_METER
  );
}

export function classifyCoordinateVerificationStatus(params: {
  source: 'gps' | 'manual';
  accuracyMeter?: number | null;
}):
  | { statusVerifikasi: 'verified'; sumber: 'gps_akurat' }
  | {
      statusVerifikasi: 'unverified';
      sumber: SchoolLocationCandidateSource;
    } {
  if (
    params.source === 'gps' &&
    typeof params.accuracyMeter === 'number' &&
    isGpsAccuracyAcceptable(params.accuracyMeter)
  ) {
    return {
      statusVerifikasi: 'verified',
      sumber: 'gps_akurat',
    };
  }

  return {
    statusVerifikasi: 'unverified',
    sumber: params.source === 'gps' ? 'gps_kurang_akurat' : 'manual',
  };
}

export function getCandidateSourceLabel(
  sumber: SchoolLocationCandidateSource,
  akurasiMeter: number | null,
): string {
  if (sumber === 'manual') {
    return 'Input manual';
  }
  if (typeof akurasiMeter === 'number' && Number.isFinite(akurasiMeter)) {
    return `GPS belum akurat (± ${formatAccuracyMeters(akurasiMeter)})`;
  }
  return 'GPS belum akurat';
}

export function formatCoordinate6(value: number): string {
  if (!Number.isFinite(value)) return '0.000000';
  return value.toFixed(6);
}

export function formatAccuracyMeters(accuracyMeter: number): string {
  if (!Number.isFinite(accuracyMeter) || accuracyMeter < 0) {
    return '-';
  }
  return `${Math.round(accuracyMeter)} meter`;
}

export function buildGoogleMapsLocationUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${formatCoordinate6(lat)},${formatCoordinate6(lng)}`;
}

export function formatWitaDateTimeLabel(value: unknown): string {
  const ms = toMillis(value);
  if (!ms) return 'Baru saja';
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
  return `${formatted} WITA`;
}

export function mapGeolocationErrorMessage(code?: number): string {
  switch (code) {
    case 1:
      return 'Izin lokasi ditolak. Aktifkan izin lokasi di peramban lalu coba lagi.';
    case 2:
      return 'Layanan lokasi belum aktif atau sinyal lokasi tidak ditemukan. Pastikan GPS perangkat menyala lalu coba lagi.';
    case 3:
      return 'Pengambilan lokasi melebihi batas waktu. Coba lagi di luar ruangan atau tempat yang lebih terbuka.';
    default:
      return 'Lokasi belum bisa diambil saat ini. Pastikan layanan lokasi perangkat aktif lalu coba lagi.';
  }
}

export function mapSchoolLocationSnapshotData(
  id: string,
  data: Record<string, unknown>,
): SchoolLocationRecord | null {
  const lat = typeof data.lat === 'number' ? data.lat : Number.NaN;
  const lng = typeof data.lng === 'number' ? data.lng : Number.NaN;
  const radiusMeter =
    typeof data.radiusMeter === 'number' ? data.radiusMeter : Number.NaN;

  if (
    validateSchoolCoordinates(lat, lng) !== '' ||
    validateSchoolRadius(radiusMeter) !== ''
  ) {
    return null;
  }

  return {
    id,
    lat,
    lng,
    radiusMeter,
    diaturOlehUid:
      typeof data.diaturOlehUid === 'string' ? data.diaturOlehUid : '',
    diaturOlehEmail:
      typeof data.diaturOlehEmail === 'string' ? data.diaturOlehEmail : '',
    diaturPada: data.diaturPada,
  };
}

export function mapSchoolLocationCandidateSnapshotData(
  id: string,
  data: Record<string, unknown>,
): SchoolLocationCandidateRecord | null {
  const lat = typeof data.lat === 'number' ? data.lat : Number.NaN;
  const lng = typeof data.lng === 'number' ? data.lng : Number.NaN;
  const radiusMeter =
    typeof data.radiusMeter === 'number' ? data.radiusMeter : Number.NaN;

  if (
    validateSchoolCoordinates(lat, lng) !== '' ||
    validateSchoolRadius(radiusMeter) !== ''
  ) {
    return null;
  }

  const rawSumber = data.sumber;
  const sumber: SchoolLocationCandidateSource =
    rawSumber === 'gps_kurang_akurat' ? 'gps_kurang_akurat' : 'manual';

  const akurasiMeter =
    typeof data.akurasiMeter === 'number' &&
    Number.isFinite(data.akurasiMeter) &&
    data.akurasiMeter >= 0
      ? data.akurasiMeter
      : null;

  return {
    id,
    lat,
    lng,
    radiusMeter,
    statusVerifikasi: 'unverified',
    sumber,
    akurasiMeter,
    diaturOlehUid:
      typeof data.diaturOlehUid === 'string' ? data.diaturOlehUid : '',
    diaturOlehEmail:
      typeof data.diaturOlehEmail === 'string' ? data.diaturOlehEmail : '',
    diaturPada: data.diaturPada,
  };
}

/**
 * Mengambil koordinat GPS admin menggunakan watchPosition (maks 15 detik, akurasi <= 25 meter)
 * tanpa geofence terhadap koordinat sekolah sebelumnya.
 */
export async function captureSchoolGpsPositionWithWatch(
  options: SampleGpsPositionOptions = {},
): Promise<CapturedGpsPosition> {
  const reading = await sampleGpsPositionWithWatch({
    ...options,
    maxAccuracyMeter: options.maxAccuracyMeter ?? MAX_GPS_ACCURACY_METER,
    timeoutMs: options.timeoutMs ?? GPS_TIMEOUT_MS,
    settleMs: options.settleMs ?? ABSEN_GPS_SETTLE_MS,
    onPermissionDeniedMessage:
      options.onPermissionDeniedMessage ?? mapGeolocationErrorMessage(1),
    onUnavailableMessage:
      options.onUnavailableMessage ?? mapGeolocationErrorMessage(2),
    onInaccurateOrTimeoutMessage:
      options.onInaccurateOrTimeoutMessage ?? POOR_GPS_ACCURACY_WARNING,
  });

  return {
    lat: reading.lat,
    lng: reading.lng,
    accuracyMeter: reading.akurasiMeter,
  };
}

export type SchoolLocationErrorKind =
  | 'permission_denied'
  | 'offline'
  | 'timeout'
  | 'unconfirmed'
  | 'unknown';

export function classifyFirestoreWriteError(
  error: unknown,
): SchoolLocationErrorKind {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' &&
          error !== null &&
          'message' in error &&
          typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : '';

  if (message === 'OFFLINE') {
    return 'offline';
  }
  if (message === 'REQUEST_TIMEOUT' || code === 'deadline-exceeded') {
    return 'timeout';
  }
  if (message === 'RESET_NOT_CONFIRMED') {
    return 'unconfirmed';
  }
  if (
    code === 'permission-denied' ||
    code === 'firestore/permission-denied' ||
    /permission[-_ ]denied|missing or insufficient permissions/i.test(message)
  ) {
    return 'permission_denied';
  }
  return 'unknown';
}

export function getResetLocationErrorMessage(error: unknown): string {
  switch (classifyFirestoreWriteError(error)) {
    case 'permission_denied':
      return 'Reset lokasi sekolah ditolak oleh server Firestore (permission-denied). Aturan keamanan Firestore (firestore.rules) yang aktif di server belum mengizinkan penghapusan /pengaturan/lokasiSekolah sehingga perlu diterapkan ke server terlebih dahulu. Lokasi lama tetap aktif.';
    case 'offline':
      return 'Perangkat sedang offline. Reset lokasi sekolah dibatalkan dan lokasi lama tetap aktif.';
    case 'timeout':
      return 'Koneksi ke server Firestore habis waktu (timeout). Reset lokasi sekolah belum dikonfirmasi dan lokasi lama tetap aktif.';
    case 'unconfirmed':
      return 'Server Firestore belum mengonfirmasi penghapusan /pengaturan/lokasiSekolah. Lokasi lama tetap aktif.';
    default:
      return 'Lokasi sekolah belum berhasil direset di server Firestore. Lokasi lama tetap aktif.';
  }
}

export function getSaveLocationErrorMessage(
  error: unknown,
  actionKind:
    | 'save_active_gps'
    | 'save_active_radius'
    | 'save_candidate_draft'
    | 'promote_candidate',
): string {
  const kind = classifyFirestoreWriteError(error);
  if (kind === 'permission_denied') {
    if (actionKind === 'save_candidate_draft') {
      return 'Draf koordinat belum bisa disimpan karena aturan keamanan Firestore terbaru belum diterapkan di server.';
    }
    return 'Penyimpanan lokasi sekolah ditolak oleh server Firestore (permission-denied). Pastikan akun Admin Utama dan aturan keamanan Firestore (firestore.rules) terbaru sudah diterapkan di server.';
  }
  if (kind === 'offline') {
    return 'Perangkat sedang offline. Lokasi sekolah belum tersimpan.';
  }
  if (kind === 'timeout') {
    return 'Koneksi ke server Firestore habis waktu (timeout). Lokasi sekolah belum tersimpan.';
  }
  return 'Lokasi sekolah belum tersimpan. Periksa internet lalu coba lagi.';
}

export async function resetSchoolLocationWithDeps(deps: {
  isOnline?: boolean;
  deleteLocationDoc: () => Promise<void>;
  verifyServerDeleted: () => Promise<boolean>;
}): Promise<void> {
  if (deps.isOnline === false) {
    throw new Error('OFFLINE');
  }

  await deps.deleteLocationDoc();

  const isDeletedOnServer = await deps.verifyServerDeleted();
  if (!isDeletedOnServer) {
    throw new Error('RESET_NOT_CONFIRMED');
  }
}

export function buildRadiusOnlyUpdateCoordinates(
  existingLocation: Pick<SchoolLocationRecord, 'lat' | 'lng'>,
  nextRadiusMeter: number,
): { lat: number; lng: number; radiusMeter: number } {
  return {
    lat: existingLocation.lat,
    lng: existingLocation.lng,
    radiusMeter: nextRadiusMeter,
  };
}



