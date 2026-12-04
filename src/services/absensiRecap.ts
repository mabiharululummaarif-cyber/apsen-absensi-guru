import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  mapAbsenSnapshotData,
  type AbsenDatangRecord,
} from './absensiHelpers';
import { ABSENSI_RECAP_QUERY_LIMIT } from './absensiRecapHelpers';

export * from './absensiRecapHelpers';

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
