import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  isPrimaryAdminEmail,
  resolveInitialRoleForUser,
  resolveInitialStatusForUser,
  resolveNextStatusForAdminAction,
  sanitizeOptionalReason,
  validateNamaLengkap,
  validateRejectionReason,
  type AdminAccountAction,
  type RawAccountStatus,
  type UserProfile,
} from './accountStatusHelpers';

export * from './accountStatusHelpers';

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

  if (assignedRole === 'admin') {
    try {
      await setDoc(doc(db, 'users', uid), {
        uid,
        namaLengkap: trimmedName,
        email: normalizedEmail,
        role: 'admin',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
    return;
  }

  const historyRef = doc(collection(db, 'statusHistory'));
  const batch = writeBatch(db);

  batch.set(doc(db, 'users', uid), {
    uid,
    namaLengkap: trimmedName,
    email: normalizedEmail,
    role: 'guru',
    status: assignedStatus,
    lastHistoryId: historyRef.id,
    statusUpdatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(historyRef, {
    targetUid: uid,
    targetName: trimmedName,
    targetEmail: normalizedEmail,
    previousStatus: 'none',
    newStatus: 'pending',
    actionType: 'register',
    reason: 'Pendaftaran akun guru baru',
    changedByUid: uid,
    changedByEmail: normalizedEmail,
    changedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function resubmitRejectedRegistration(
  uid: string,
  email: string,
  namaLengkap: string,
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

  const userPath = `users/${uid}`;
  const historyRef = doc(collection(db, 'statusHistory'));
  const batch = writeBatch(db);

  batch.update(doc(db, 'users', uid), {
    namaLengkap: trimmedName,
    status: 'pending',
    statusReason: '',
    lastHistoryId: historyRef.id,
    statusUpdatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(historyRef, {
    targetUid: uid,
    targetName: trimmedName,
    targetEmail: normalizedEmail,
    previousStatus: 'rejected',
    newStatus: 'pending',
    actionType: 'resubmit',
    reason: 'Data diperbaiki dan diajukan ulang oleh guru',
    changedByUid: uid,
    changedByEmail: normalizedEmail,
    changedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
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
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export interface UpdateTeacherStatusParams {
  targetUser: UserProfile;
  action: AdminAccountAction;
  reason?: string;
  adminUid: string;
  adminEmail: string;
}

export async function updateTeacherAccountStatus({
  targetUser,
  action,
  reason,
  adminUid,
  adminEmail,
}: UpdateTeacherStatusParams): Promise<void> {
  if (targetUser.role !== 'guru' || targetUser.uid === adminUid) {
    throw new Error('Perubahan status hanya berlaku untuk akun guru.');
  }

  const nextStatus = resolveNextStatusForAdminAction(action);
  const sanitizedReason = sanitizeOptionalReason(reason);

  if (action === 'reject') {
    const reasonError = validateRejectionReason(sanitizedReason);
    if (reasonError) {
      throw new Error(reasonError);
    }
  }

  const previousStatus: RawAccountStatus =
    targetUser.rawStatus ?? targetUser.status;
  const profileStatusReason =
    action === 'reject' || action === 'block' ? sanitizedReason : '';

  const historyReason =
    sanitizedReason ||
    (action === 'approve'
      ? 'Pendaftaran disetujui oleh admin utama'
      : action === 'block'
        ? 'Akun diblokir oleh admin utama'
        : 'Akun diaktifkan kembali oleh admin utama');

  const userPath = `users/${targetUser.uid}`;
  const historyRef = doc(collection(db, 'statusHistory'));
  const batch = writeBatch(db);

  batch.update(doc(db, 'users', targetUser.uid), {
    status: nextStatus,
    statusReason: profileStatusReason,
    reviewedByUid: adminUid,
    reviewedByEmail: adminEmail.trim(),
    lastHistoryId: historyRef.id,
    statusUpdatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(historyRef, {
    targetUid: targetUser.uid,
    targetName: targetUser.namaLengkap.trim(),
    targetEmail: targetUser.email.trim(),
    previousStatus,
    newStatus: nextStatus,
    actionType: action,
    reason: historyReason,
    changedByUid: adminUid,
    changedByEmail: adminEmail.trim(),
    changedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}
