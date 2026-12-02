export type UserRole = 'guru' | 'admin';
export type CanonicalAccountStatus =
  | 'pending'
  | 'active'
  | 'rejected'
  | 'blocked';
export type LegacyAccountStatus = 'menunggu' | 'aktif' | 'nonaktif';
export type RawAccountStatus = CanonicalAccountStatus | LegacyAccountStatus;
export type AccountStatus = CanonicalAccountStatus;

export type StatusActionType =
  | 'register'
  | 'resubmit'
  | 'approve'
  | 'reject'
  | 'block'
  | 'reactivate';

export type AdminAccountAction = 'approve' | 'reject' | 'block' | 'reactivate';

export const PRIMARY_ADMIN_EMAIL = 'mabiharululummaarif321@gmail.com';

// Batas panjang disinkronkan persis dengan firebase-blueprint.json dan firestore.rules
export const NAMA_LENGKAP_MIN_LENGTH = 3;
export const NAMA_LENGKAP_MAX_LENGTH = 120;
export const STATUS_REASON_MIN_LENGTH = 3;
export const STATUS_REASON_MAX_LENGTH = 500;

export interface UserProfile {
  uid: string;
  namaLengkap: string;
  email: string;
  role: UserRole;
  status: CanonicalAccountStatus;
  rawStatus?: RawAccountStatus;
  statusReason?: string;
  reviewedByUid?: string;
  reviewedByEmail?: string;
  lastHistoryId?: string;
  statusUpdatedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StatusHistoryEntry {
  id: string;
  targetUid: string;
  targetName: string;
  targetEmail: string;
  previousStatus: RawAccountStatus | 'none';
  newStatus: CanonicalAccountStatus;
  actionType: StatusActionType;
  reason: string;
  changedByUid: string;
  changedByEmail: string;
  changedAt?: unknown;
}

export function normalizeAccountStatus(value: unknown): CanonicalAccountStatus {
  if (value === 'active' || value === 'aktif') return 'active';
  if (value === 'rejected') return 'rejected';
  if (value === 'blocked' || value === 'nonaktif') return 'blocked';
  return 'pending';
}

export function parseRawAccountStatus(value: unknown): RawAccountStatus {
  if (
    value === 'pending' ||
    value === 'active' ||
    value === 'rejected' ||
    value === 'blocked' ||
    value === 'menunggu' ||
    value === 'aktif' ||
    value === 'nonaktif'
  ) {
    return value;
  }
  return 'pending';
}

export function mapUserSnapshotData(
  fallbackUid: string,
  data: Record<string, unknown>,
  fallbackEmail = '',
): UserProfile {
  const rawStatus = parseRawAccountStatus(data.status);
  return {
    uid: typeof data.uid === 'string' && data.uid ? data.uid : fallbackUid,
    namaLengkap: typeof data.namaLengkap === 'string' ? data.namaLengkap : '',
    email:
      typeof data.email === 'string' && data.email
        ? data.email
        : fallbackEmail,
    role: data.role === 'admin' ? 'admin' : 'guru',
    status: normalizeAccountStatus(rawStatus),
    rawStatus,
    statusReason:
      typeof data.statusReason === 'string' ? data.statusReason : '',
    reviewedByUid:
      typeof data.reviewedByUid === 'string' ? data.reviewedByUid : undefined,
    reviewedByEmail:
      typeof data.reviewedByEmail === 'string'
        ? data.reviewedByEmail
        : undefined,
    lastHistoryId:
      typeof data.lastHistoryId === 'string' ? data.lastHistoryId : undefined,
    statusUpdatedAt: data.statusUpdatedAt,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function isPrimaryAdminEmail(
  email: string | null | undefined,
  emailVerified?: boolean,
): boolean {
  if (!emailVerified || !email) return false;
  return email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

export function resolveInitialRoleForUser(
  email: string | null | undefined,
  emailVerified?: boolean,
): UserRole {
  return isPrimaryAdminEmail(email, emailVerified) ? 'admin' : 'guru';
}

export function resolveInitialStatusForUser(
  email: string | null | undefined,
  emailVerified?: boolean,
): CanonicalAccountStatus {
  return isPrimaryAdminEmail(email, emailVerified) ? 'active' : 'pending';
}

export function resolvePrimaryAdminDisplayName(
  displayName: string | null | undefined,
): string {
  const trimmed = (displayName ?? '').trim();
  if (trimmed.length < NAMA_LENGKAP_MIN_LENGTH) {
    return 'Admin Utama';
  }
  const bounded = trimmed.slice(0, NAMA_LENGKAP_MAX_LENGTH).trim();
  return bounded.length >= NAMA_LENGKAP_MIN_LENGTH ? bounded : 'Admin Utama';
}

export function validateNamaLengkap(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Nama lengkap beserta gelar belum diisi.';
  }
  if (trimmed.length < NAMA_LENGKAP_MIN_LENGTH) {
    return `Nama lengkap minimal ${NAMA_LENGKAP_MIN_LENGTH} karakter.`;
  }
  if (trimmed.length > NAMA_LENGKAP_MAX_LENGTH) {
    return `Nama lengkap maksimal ${NAMA_LENGKAP_MAX_LENGTH} karakter.`;
  }
  return '';
}

export function validateRejectionReason(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Alasan penolakan wajib diisi agar guru tahu bagian yang perlu diperbaiki.';
  }
  if (trimmed.length < STATUS_REASON_MIN_LENGTH) {
    return `Alasan penolakan minimal ${STATUS_REASON_MIN_LENGTH} karakter.`;
  }
  if (trimmed.length > STATUS_REASON_MAX_LENGTH) {
    return `Alasan penolakan maksimal ${STATUS_REASON_MAX_LENGTH} karakter.`;
  }
  return '';
}

export function sanitizeOptionalReason(value: string | undefined): string {
  if (!value) return '';
  return value.trim().slice(0, STATUS_REASON_MAX_LENGTH);
}

export function resolveNextStatusForAdminAction(
  action: AdminAccountAction,
): CanonicalAccountStatus {
  switch (action) {
    case 'approve':
    case 'reactivate':
      return 'active';
    case 'reject':
      return 'rejected';
    case 'block':
      return 'blocked';
  }
}

export function getStatusLabel(status: CanonicalAccountStatus | string): string {
  const normalized = status === 'none' ? 'none' : normalizeAccountStatus(status);
  switch (normalized) {
    case 'active':
      return 'Aktif';
    case 'rejected':
      return 'Ditolak';
    case 'blocked':
      return 'Diblokir';
    case 'pending':
      return 'Menunggu Persetujuan';
    default:
      return 'Belum Terdaftar';
  }
}

export function getActionLabel(actionType: StatusActionType | string): string {
  switch (actionType) {
    case 'register':
      return 'Pendaftaran Baru';
    case 'resubmit':
      return 'Pengajuan Ulang';
    case 'approve':
      return 'Disetujui';
    case 'reject':
      return 'Ditolak';
    case 'block':
      return 'Diblokir';
    case 'reactivate':
      return 'Diaktifkan Kembali';
    default:
      return 'Perubahan Status';
  }
}

export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'seconds' in value &&
    typeof (value as { seconds?: unknown }).seconds === 'number'
  ) {
    return (value as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function formatFirestoreDateTime(
  value: unknown,
  withTime = true,
): string {
  const ms = toMillis(value);
  if (!ms) return 'Baru saja';
  const date = new Date(ms);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date);
}
