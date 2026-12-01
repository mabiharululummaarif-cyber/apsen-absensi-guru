import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';

export type UserRole = 'guru' | 'admin';
export type AccountStatus = 'menunggu' | 'aktif' | 'nonaktif';

export const PRIMARY_ADMIN_EMAIL = 'mabiharululummaarif321@gmail.com';

export interface UserProfile {
  uid: string;
  namaLengkap: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// Batas panjang disinkronkan persis dengan firebase-blueprint.json dan firestore.rules
export const NAMA_LENGKAP_MIN_LENGTH = 3;
export const NAMA_LENGKAP_MAX_LENGTH = 120;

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
): AccountStatus {
  return isPrimaryAdminEmail(email, emailVerified) ? 'aktif' : 'menunggu';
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

export async function createUserProfile(
  uid: string,
  email: string,
  namaLengkap: string,
  emailVerified = false,
): Promise<void> {
  const trimmedName = namaLengkap.trim();
  const validationError = validateNamaLengkap(trimmedName);
  if (validationError) {
    throw new Error(validationError);
  }

  const normalizedEmail = email.trim();
  if (!normalizedEmail) {
    throw new Error('Email Google tidak ditemukan.');
  }

  const assignedRole = resolveInitialRoleForUser(normalizedEmail, emailVerified);
  const assignedStatus = resolveInitialStatusForUser(
    normalizedEmail,
    emailVerified,
  );
  const userPath = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), {
      uid,
      namaLengkap: trimmedName,
      email: normalizedEmail,
      role: assignedRole,
      status: assignedStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function syncPrimaryAdminRole(
  uid: string,
  email: string | null | undefined,
  emailVerified?: boolean,
): Promise<void> {
  if (!isPrimaryAdminEmail(email, emailVerified)) {
    return;
  }

  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      role: 'admin',
      status: 'aktif',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}
