import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  chunkArray,
  isPrimaryAdminEmail,
  mapUserSnapshotData,
  resolveInitialRoleForUser,
  resolveInitialStatusForUser,
  resolveNextStatusForAdminAction,
  sanitizeOptionalReason,
  validateDeletionReason,
  validateNamaLengkap,
  validateRejectionReason,
  type AdminAccountAction,
  type UserProfile,
} from './accountStatusHelpers';

export * from './accountStatusHelpers';

// Mencari dokumen guru lama (read-only) jika ID dokumen di koleksi users tidak sama dengan Firebase Auth UID
export async function findLegacyUserProfile(
  uid: string,
  email: string | null | undefined,
  emailVerified?: boolean,
): Promise<UserProfile | null> {
  if (!emailVerified) {
    return null;
  }

  const usersRef = collection(db, 'users');

  const uidSnap = await getDocs(
    query(usersRef, where('uid', '==', uid), limit(1)),
  );
  if (!uidSnap.empty) {
    const docSnap = uidSnap.docs[0];
    return mapUserSnapshotData(
      docSnap.id,
      docSnap.data() as Record<string, unknown>,
      email ?? '',
    );
  }

  const trimmedEmail = (email ?? '').trim();
  if (!trimmedEmail) {
    return null;
  }

  const emailCandidates = Array.from(
    new Set([trimmedEmail, trimmedEmail.toLowerCase()]),
  );

  for (const candidate of emailCandidates) {
    try {
      const emailSnap = await getDocs(
        query(usersRef, where('email', '==', candidate), limit(1)),
      );
      if (!emailSnap.empty) {
        const docSnap = emailSnap.docs[0];
        return mapUserSnapshotData(
          docSnap.id,
          docSnap.data() as Record<string, unknown>,
          trimmedEmail,
        );
      }
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'permission-denied') {
        continue;
      }
      throw error;
    }
  }

  return null;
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
  targetDocId: string,
  email: string,
  namaLengkap: string,
  actorUid = targetDocId,
  previousStatus = 'rejected',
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

  const userPath = `users/${targetDocId}`;
  const historyRef = doc(collection(db, 'statusHistory'));
  const batch = writeBatch(db);

  batch.update(doc(db, 'users', targetDocId), {
    namaLengkap: trimmedName,
    status: 'pending',
    statusReason: '',
    lastHistoryId: historyRef.id,
    statusUpdatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(historyRef, {
    targetUid: targetDocId,
    targetName: trimmedName,
    targetEmail: normalizedEmail,
    previousStatus,
    newStatus: 'pending',
    actionType: 'resubmit',
    reason: 'Data diperbaiki dan diajukan ulang oleh guru',
    changedByUid: actorUid,
    changedByEmail: normalizedEmail,
    changedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function updatePendingTeacherName(
  targetDocId: string,
  namaLengkap: string,
): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const trimmedName = namaLengkap.trim();
  const validationError = validateNamaLengkap(trimmedName);
  if (validationError) {
    throw new Error(validationError);
  }

  const userPath = `users/${targetDocId}`;
  try {
    await updateDoc(doc(db, 'users', targetDocId), {
      namaLengkap: trimmedName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  return trimmedName;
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
  const targetDocId = targetUser.docId ?? targetUser.uid;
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

  const previousStatus = targetUser.rawStatus ?? targetUser.status;
  const profileStatusReason =
    action === 'reject' || action === 'block' ? sanitizedReason : '';

  const historyReason =
    sanitizedReason ||
    (action === 'approve'
      ? 'Pendaftaran disetujui oleh admin utama'
      : action === 'block'
        ? 'Akun diblokir oleh admin utama'
        : 'Akun diaktifkan kembali oleh admin utama');

  const safeTargetName =
    targetUser.namaLengkap.trim() ||
    targetUser.email.trim() ||
    'Guru Terdaftar';
  const userPath = `users/${targetDocId}`;
  const historyRef = doc(collection(db, 'statusHistory'));
  const batch = writeBatch(db);

  batch.update(doc(db, 'users', targetDocId), {
    status: nextStatus,
    statusReason: profileStatusReason,
    reviewedByUid: adminUid,
    reviewedByEmail: adminEmail.trim(),
    lastHistoryId: historyRef.id,
    statusUpdatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(historyRef, {
    targetUid: targetDocId,
    targetName: safeTargetName,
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

export interface DeleteTeacherAccountParams {
  targetUser: UserProfile;
  adminUid: string;
  reason: string;
}

const FIRESTORE_BATCH_LIMIT = 500;

export async function deleteTeacherAccountAndHistory({
  targetUser,
  adminUid,
  reason,
}: DeleteTeacherAccountParams): Promise<void> {
  const targetDocId = targetUser.docId ?? targetUser.uid;
  if (
    targetUser.role !== 'guru' ||
    targetUser.status !== 'active' ||
    targetUser.uid === adminUid ||
    targetDocId === adminUid
  ) {
    throw new Error(
      'Penghapusan akun hanya berlaku untuk akun guru berstatus aktif.',
    );
  }

  const reasonError = validateDeletionReason(reason);
  if (reasonError) {
    throw new Error(reasonError);
  }

  const userPath = `users/${targetDocId}`;
  const historyRefMap = new Map<string, DocumentReference>();
  const targetIdsToMatch = Array.from(
    new Set([targetDocId, targetUser.uid].filter((id) => Boolean(id))),
  );

  try {
    for (const matchedTargetUid of targetIdsToMatch) {
      const historySnap = await getDocs(
        query(
          collection(db, 'statusHistory'),
          where('targetUid', '==', matchedTargetUid),
        ),
      );
      historySnap.forEach((docSnap) => {
        historyRefMap.set(docSnap.id, docSnap.ref);
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'statusHistory');
  }

  const userDocRef = doc(db, 'users', targetDocId);
  const refsToDelete: DocumentReference[] = [
    ...historyRefMap.values(),
    userDocRef,
  ];
  const batches = chunkArray(refsToDelete, FIRESTORE_BATCH_LIMIT);

  try {
    for (const refChunk of batches) {
      const batch = writeBatch(db);
      for (const ref of refChunk) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }
}
