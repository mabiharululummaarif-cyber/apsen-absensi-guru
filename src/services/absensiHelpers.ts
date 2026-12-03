import { toMillis } from './accountStatusHelpers';

export const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface AbsenDatangRecord {
  id: string;
  uid: string;
  namaLengkap: string;
  email: string;
  tanggal: string;
  waktuDatang?: unknown;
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
  };
}

export interface AbsenErrorDetails {
  code: string;
  rawMessage: string;
}

export interface AbsenClientDiagnosticsInput {
  authUid: string | null;
  emailVerified: boolean | null;
  profileDocId?: string | null;
  profileUid: string;
  profileRole: string;
  profileStatus: string;
  profileRawStatus?: string;
}

export function extractAbsenFirebaseError(error: unknown): AbsenErrorDetails {
  const rawCode =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.trim()
      : '';

  const rawMessage =
    error instanceof Error
      ? error.message.trim()
      : typeof error === 'object' &&
          error !== null &&
          'message' in error &&
          typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message.trim()
        : String(error ?? '').trim();

  if (rawCode) {
    return {
      code: rawCode,
      rawMessage: rawMessage || rawCode,
    };
  }

  if (
    rawMessage === 'OFFLINE' ||
    rawMessage === 'REQUEST_TIMEOUT' ||
    rawMessage === 'ABSEN_NOT_FOUND_AFTER_WRITE'
  ) {
    return {
      code: rawMessage,
      rawMessage,
    };
  }

  return {
    code: 'unknown',
    rawMessage: rawMessage || 'Terjadi kesalahan yang tidak diketahui.',
  };
}

export function collectAbsenRuleMismatchHints(
  input: AbsenClientDiagnosticsInput,
): string[] {
  const hints: string[] = [];

  if (input.emailVerified !== true) {
    hints.push('emailVerified bukan true pada sesi Google.');
  }
  if (!input.authUid) {
    hints.push('Sesi Firebase Auth tidak ditemukan.');
  } else {
    if (input.profileDocId && input.profileDocId !== input.authUid) {
      hints.push(
        `ID dokumen profil (${input.profileDocId}) berbeda dengan UID login (${input.authUid}).`,
      );
    }
    if (input.profileUid !== input.authUid) {
      hints.push(
        `Field uid profil (${input.profileUid}) berbeda dengan UID login (${input.authUid}).`,
      );
    }
  }
  if (input.profileRole !== 'guru') {
    hints.push(`Role profil adalah '${input.profileRole}', bukan 'guru'.`);
  }
  if (input.profileRawStatus && input.profileRawStatus !== 'active') {
    hints.push(
      `Status asli dokumen di Firestore adalah '${input.profileRawStatus}', sedangkan rules mewajibkan 'active'.`,
    );
  } else if (input.profileStatus !== 'active') {
    hints.push(`Status profil adalah '${input.profileStatus}', bukan 'active'.`);
  }

  return hints;
}

export function formatAbsenDiagnosticErrorMessage(
  operationLabel: string,
  error: unknown,
  diagnostics?: AbsenClientDiagnosticsInput,
): string {
  const { code, rawMessage } = extractAbsenFirebaseError(error);
  const mismatchHints = diagnostics
    ? collectAbsenRuleMismatchHints(diagnostics)
    : [];

  let baseReason = `${operationLabel} gagal.`;
  if (code === 'permission-denied' || code === 'firestore/permission-denied') {
    baseReason = `${operationLabel} ditolak oleh Firestore Security Rules.`;
  } else if (code === 'unauthenticated' || code === 'firestore/unauthenticated') {
    baseReason = `${operationLabel} ditolak karena sesi autentikasi belum terverifikasi.`;
  } else if (code === 'unavailable' || code === 'firestore/unavailable') {
    baseReason = `${operationLabel} gagal karena layanan Firestore tidak dapat dijangkau.`;
  } else if (code === 'REQUEST_TIMEOUT') {
    baseReason = `${operationLabel} melewati batas waktu 15 detik tanpa respons server.`;
  } else if (code === 'OFFLINE') {
    baseReason = `${operationLabel} dibatalkan karena browser melaporkan status offline.`;
  }

  const hintSuffix =
    mismatchHints.length > 0
      ? ` Indikasi lokal: ${mismatchHints.join(' ')}`
      : '';

  return `${baseReason} Kode: ${code}. Pesan asli: ${rawMessage}.${hintSuffix}`;
}

