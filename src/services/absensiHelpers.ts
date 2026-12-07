import { toMillis } from './accountStatusHelpers';

export const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface AbsenDatangRecord {
  id: string;
  uid: string;
  namaLengkap: string;
  email: string;
  tanggal: string;
  waktuDatang?: unknown;
  waktuPulang?: unknown;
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

export function mapAbsenSnapshotData(
  id: string,
  data: Record<string, unknown>,
): AbsenDatangRecord {
  return {
    id,
    uid: typeof data.uid === 'string' ? data.uid : '',
    namaLengkap: typeof data.namaLengkap === 'string' ? data.namaLengkap : '',
    email: typeof data.email === 'string' ? data.email : '',
    tanggal: typeof data.tanggal === 'string' ? data.tanggal : '',
    waktuDatang: data.waktuDatang,
    waktuPulang: data.waktuPulang,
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
