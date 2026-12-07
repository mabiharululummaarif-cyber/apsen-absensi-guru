import { toMillis } from './accountStatusHelpers';

export const SCHOOL_LOCATION_COLLECTION = 'pengaturan';
export const SCHOOL_LOCATION_DOC_ID = 'lokasiSekolah';

export const DEFAULT_RADIUS_METER = 150;
export const MIN_RADIUS_METER = 50;
export const MAX_RADIUS_METER = 500;
export const MAX_GPS_ACCURACY_METER = 50;
export const GPS_TIMEOUT_MS = 20000;

export const SCHOOL_LOCATION_CONFIRMATION_MESSAGE =
  'Lokasi ini akan menjadi acuan absen guru. Pastikan Anda sedang berada di sekolah. Lanjutkan?';
export const POOR_GPS_ACCURACY_WARNING =
  'Akurasi kurang baik. Coba di luar ruangan lalu ulangi.';

export interface SchoolLocationRecord {
  id: string;
  lat: number;
  lng: number;
  radiusMeter: number;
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
    return 'Koordinat lintang lokasi sekolah tidak valid.';
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return 'Koordinat bujur lokasi sekolah tidak valid.';
  }
  return '';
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
