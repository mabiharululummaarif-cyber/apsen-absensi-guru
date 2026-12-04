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
  docId?: string;
  namaLengkap: string;
  email: string;
  role: UserRole;
  status: CanonicalAccountStatus;
  rawStatus?: string;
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
  previousStatus: string;
  newStatus: CanonicalAccountStatus;
  actionType: StatusActionType;
  reason: string;
  changedByUid: string;
  changedByEmail: string;
  changedAt?: unknown;
}

export function normalizeAccountStatus(
  value: unknown,
  fallbackData?: Record<string, unknown>,
): CanonicalAccountStatus {
  const normalized =
    typeof value === 'string' ? value.trim().toLowerCase() : '';

  if (
    normalized === 'active' ||
    normalized === 'aktif' ||
    normalized === 'approved' ||
    normalized === 'disetujui'
  ) {
    return 'active';
  }
  if (normalized === 'rejected' || normalized === 'ditolak') {
    return 'rejected';
  }
  if (
    normalized === 'blocked' ||
    normalized === 'nonaktif' ||
    normalized === 'disabled' ||
    normalized === 'diblokir'
  ) {
    return 'blocked';
  }
  if (normalized === 'pending' || normalized === 'menunggu') {
    return 'pending';
  }

  // Dukungan flag boolean lama jika field status belum ada pada dokumen lama
  if (!normalized && fallbackData) {
    if (
      fallbackData.blocked === true ||
      fallbackData.disabled === true ||
      fallbackData.isActive === false ||
      fallbackData.aktif === false
    ) {
      return 'blocked';
    }
    if (fallbackData.isActive === true || fallbackData.aktif === true) {
      return 'active';
    }
  }

  return 'pending';
}

export function parseRawAccountStatus(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return 'pending';
}

export function extractNamaLengkap(data: Record<string, unknown>): string {
  const candidates = [
    data.namaLengkap,
    data.nama,
    data.name,
    data.fullName,
    data.displayName,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
}

export function extractEmail(
  data: Record<string, unknown>,
  fallbackEmail = '',
): string {
  const candidates = [data.email, data.userEmail, fallbackEmail];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
}

export function extractUserRole(data: Record<string, unknown>): UserRole {
  if (
    typeof data.role === 'string' &&
    data.role.trim().toLowerCase() === 'admin'
  ) {
    return 'admin';
  }
  return 'guru';
}

export function mapUserSnapshotData(
  docId: string,
  data: Record<string, unknown>,
  fallbackEmail = '',
): UserProfile {
  const rawStatus = parseRawAccountStatus(data.status);
  return {
    uid: typeof data.uid === 'string' && data.uid.trim() ? data.uid.trim() : docId,
    docId,
    namaLengkap: extractNamaLengkap(data),
    email: extractEmail(data, fallbackEmail),
    role: extractUserRole(data),
    status: normalizeAccountStatus(data.status, data),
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

export function validateDeletionReason(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Alasan penghapusan wajib diisi.';
  }
  if (trimmed.length > STATUS_REASON_MAX_LENGTH) {
    return `Alasan penghapusan maksimal ${STATUS_REASON_MAX_LENGTH} karakter.`;
  }
  return '';
}

export function canDeleteTeacherAccount(
  teacher: Pick<UserProfile, 'role' | 'status' | 'uid' | 'docId'>,
  adminUid: string,
): boolean {
  return (
    teacher.role === 'guru' &&
    teacher.status === 'active' &&
    teacher.uid !== adminUid &&
    (teacher.docId ?? teacher.uid) !== adminUid
  );
}

export interface AdminCardVisibleActions {
  canApprove: boolean;
  canReject: boolean;
  canReactivate: boolean;
  canViewHistory: boolean;
  canDelete: boolean;
}

export function getVisibleAdminCardActions(
  teacher: Pick<UserProfile, 'role' | 'status' | 'uid' | 'docId'>,
  adminUid: string,
): AdminCardVisibleActions {
  return {
    canApprove: teacher.status === 'pending' || teacher.status === 'rejected',
    canReject: teacher.status === 'pending',
    canReactivate: teacher.status === 'blocked',
    canViewHistory: true,
    canDelete: canDeleteTeacherAccount(teacher, adminUid),
  };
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

export function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  if (chunkSize <= 0) {
    throw new Error('Ukuran batch harus lebih dari 0.');
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}
