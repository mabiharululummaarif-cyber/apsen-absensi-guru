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

