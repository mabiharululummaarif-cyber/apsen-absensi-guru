import {
  collection,
  deleteField,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  buildAbsensiLogId,
  mapAbsenSnapshotData,
  mapAbsensiLogSnapshotData,
  validateAbsensiCorrectionReason,
  type AbsenDatangRecord,
  type AbsensiCorrectionType,
  type AbsensiLogRecord,
} from './absensiHelpers';
import { toMillis } from './accountStatusHelpers';
import { ABSENSI_RECAP_QUERY_LIMIT } from './absensiRecapHelpers';

export * from './absensiRecapHelpers';

const CORRECTION_TIMEOUT_MS = 15000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('REQUEST_TIMEOUT'));
    }, timeoutMs);

    promise
      .then((value) => {
        window.clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        window.clearTimeout(timer);
        reject(error);
      });
  });
}

export function subscribeDailyAbsensiByDate(params: {
  tanggal: string;
  onData: (records: AbsenDatangRecord[]) => void;
  onError: () => void;
}): () => void {
  const absensiQuery = query(
    collection(db, 'absensi'),
    where('tanggal', '==', params.tanggal),
    limit(ABSENSI_RECAP_QUERY_LIMIT),
  );

  return onSnapshot(
    absensiQuery,
    (snapshot) => {
      const records = snapshot.docs.map((docSnap) =>
        mapAbsenSnapshotData(
          docSnap.id,
          docSnap.data() as Record<string, unknown>,
        ),
      );
      params.onData(records);
    },
    () => {
      params.onError();
    },
  );
}

export function subscribeAbsensiCorrectionLogsByDate(params: {
  tanggal: string;
  onData: (logs: AbsensiLogRecord[]) => void;
  onError: () => void;
}): () => void {
  const logsQuery = query(
    collection(db, 'absensiLog'),
    where('tanggal', '==', params.tanggal),
    limit(200),
  );

  return onSnapshot(
    logsQuery,
    (snapshot) => {
      const logs = snapshot.docs
        .map((docSnap) =>
          mapAbsensiLogSnapshotData(
            docSnap.id,
            docSnap.data() as Record<string, unknown>,
          ),
        )
        .sort((a, b) => {
          const diff = toMillis(b.dikoreksiPada) - toMillis(a.dikoreksiPada);
          if (diff !== 0) return diff;
          return b.id.localeCompare(a.id);
        });
      params.onData(logs);
    },
    () => {
      params.onError();
    },
  );
}

export async function correctTeacherAbsensi(params: {
  record: AbsenDatangRecord;
  jenis: AbsensiCorrectionType;
  alasan: string;
  adminUid: string;
  adminEmail: string;
}): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('OFFLINE');
  }

  const { record, jenis, alasan, adminUid, adminEmail } = params;
  const reasonError = validateAbsensiCorrectionReason(alasan);
  if (reasonError) {
    throw new Error(reasonError);
  }

  if (!record.id || !record.waktuDatang) {
    throw new Error('Data absensi tidak lengkap.');
  }

  if (jenis === 'hapus_jam_pulang' && !record.waktuPulang) {
    throw new Error('Jam pulang belum tercatat.');
  }

  const logId = buildAbsensiLogId(
    record.id,
    jenis,
    jenis === 'hapus_jam_pulang' ? record.waktuPulang : record.waktuDatang,
  );

  const batch = writeBatch(db);
  const absenRef = doc(db, 'absensi', record.id);
  const logRef = doc(db, 'absensiLog', logId);

  if (jenis === 'hapus_jam_pulang') {
    batch.update(absenRef, {
      waktuPulang: deleteField(),
      lokasiPulang: deleteField(),
    });
  } else {
    batch.delete(absenRef);
  }

  batch.set(logRef, {
    absenId: record.id,
    targetUid: record.uid,
    targetName: record.namaLengkap,
    targetEmail: record.email,
    tanggal: record.tanggal,
    jenis,
    waktuDatangAsal: record.waktuDatang,
    waktuPulangAsal: record.waktuPulang ?? null,
    alasan: alasan.trim(),
    dikoreksiOlehUid: adminUid,
    dikoreksiOlehEmail: adminEmail.trim(),
    dikoreksiPada: serverTimestamp(),
  });

  await withTimeout(batch.commit(), CORRECTION_TIMEOUT_MS);
}

