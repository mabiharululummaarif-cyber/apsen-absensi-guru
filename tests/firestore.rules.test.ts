/// <reference types="node" />

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { formatWitaDateKey } from '../src/services/absensiHelpers.ts';

const DEMO_PROJECT_ID = 'demo-apsen-rules-test';
const ADMIN_EMAIL = 'mabiharululummaarif321@gmail.com';
const DEFAULT_SCHOOL_LAT = -8.583069;
const DEFAULT_SCHOOL_LNG = 116.116543;
const DEFAULT_SCHOOL_RADIUS = 15;
const VALID_ABSEN_LOKASI = {
  lat: -8.58315,
  lng: 116.116543,
  akurasiMeter: 15,
};

let testEnv: RulesTestEnvironment;

function parseEmulatorHost(): { host: string; port: number } {
  const raw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = raw.split(':');
  return {
    host: host || '127.0.0.1',
    port: Number(portStr) || 8080,
  };
}

async function seedSchoolLocation(
  lat = DEFAULT_SCHOOL_LAT,
  lng = DEFAULT_SCHOOL_LNG,
  radiusMeter = DEFAULT_SCHOOL_RADIUS,
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'pengaturan', 'lokasiSekolah'), {
      lat,
      lng,
      radiusMeter,
      diaturOlehUid: 'admin-seed',
      diaturOlehEmail: ADMIN_EMAIL,
      diaturPada: Timestamp.now(),
    });
  });
}

async function seedUser(
  uid: string,
  data: {
    namaLengkap: string;
    email: string;
    role: string;
    status: string;
  },
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', uid), {
      uid,
      namaLengkap: data.namaLengkap,
      email: data.email,
      role: data.role,
      status: data.status,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  });
}

async function seedAbsensi(
  absenId: string,
  data: {
    uid: string;
    namaLengkap: string;
    email: string;
    tanggal: string;
  },
): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'absensi', absenId), {
      uid: data.uid,
      namaLengkap: data.namaLengkap,
      email: data.email,
      tanggal: data.tanggal,
      waktuDatang: Timestamp.now(),
    });
  });
}

before(async () => {
  const rules = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8',
  );
  const { host, port } = parseEmulatorHost();
  testEnv = await initializeTestEnvironment({
    projectId: DEMO_PROJECT_ID,
    firestore: { rules, host, port },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

describe('Firestore Security Rules Runtime: /absensi/{absenId}', () => {
  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  test('guru active dapat membaca dokumen absensinya sendiri (get & list)', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const uid = 'guru-active-1';
    const absenId = `${uid}_${todayWita}`;

    await seedUser(uid, {
      namaLengkap: 'Ahmad Fauzi, S.Pd.',
      email: 'ahmad@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedAbsensi(absenId, {
      uid,
      namaLengkap: 'Ahmad Fauzi, S.Pd.',
      email: 'ahmad@example.com',
      tanggal: todayWita,
    });

    const db = testEnv
      .authenticatedContext(uid, {
        email: 'ahmad@example.com',
        email_verified: true,
      })
      .firestore();

    const docSnap = await assertSucceeds(getDoc(doc(db, 'absensi', absenId)));
    assert.equal(docSnap.exists(), true);
    assert.equal(docSnap.data()?.uid, uid);

    const listSnap = await assertSucceeds(
      getDocs(query(collection(db, 'absensi'), where('uid', '==', uid))),
    );
    assert.equal(listSnap.size, 1);
  });

  test('guru active dapat memeriksa dokumen absensi hari ini yang belum ada, dan format ID salah atau belum terverifikasi ditolak', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const uid = 'guru-active-belum';
    const ownAbsenId = `${uid}_${todayWita}`;
    const otherAbsenId = `guru-lain_${todayWita}`;

    await seedUser(uid, {
      namaLengkap: 'Siti Aminah, M.Pd.',
      email: 'siti@example.com',
      role: 'guru',
      status: 'active',
    });

    const db = testEnv
      .authenticatedContext(uid, {
        email: 'siti@example.com',
        email_verified: true,
      })
      .firestore();

    const snap = await assertSucceeds(getDoc(doc(db, 'absensi', ownAbsenId)));
    assert.equal(snap.exists(), false);

    // Format tanggal salah atau ID milik guru lain ditolak
    await assertFails(getDoc(doc(db, 'absensi', `${uid}_bukan-tgl`)));
    await assertFails(getDoc(doc(db, 'absensi', `${uid}_2026-12-4`)));
    await assertFails(getDoc(doc(db, 'absensi', otherAbsenId)));

    // Pengguna dengan email belum terverifikasi ditolak
    const unverifiedDb = testEnv
      .authenticatedContext(uid, {
        email: 'siti@example.com',
        email_verified: false,
      })
      .firestore();
    await assertFails(getDoc(doc(unverifiedDb, 'absensi', ownAbsenId)));
  });

  test("guru pending, rejected, blocked, dan status lama 'aktif' ditolak membuat absensi", async () => {
    const todayWita = formatWitaDateKey(new Date());
    await seedSchoolLocation();
    const disallowedCases = [
      { uid: 'guru-pending', email: 'pending@example.com', status: 'pending' },
      { uid: 'guru-rejected', email: 'rejected@example.com', status: 'rejected' },
      { uid: 'guru-blocked', email: 'blocked@example.com', status: 'blocked' },
      { uid: 'guru-aktif-lama', email: 'aktiflama@example.com', status: 'aktif' },
    ];

    for (const item of disallowedCases) {
      await seedUser(item.uid, {
        namaLengkap: `Guru ${item.status}`,
        email: item.email,
        role: 'guru',
        status: item.status,
      });

      const db = testEnv
        .authenticatedContext(item.uid, {
          email: item.email,
          email_verified: true,
        })
        .firestore();

      await assertFails(
        setDoc(doc(db, 'absensi', `${item.uid}_${todayWita}`), {
          uid: item.uid,
          namaLengkap: `Guru ${item.status}`,
          email: item.email,
          tanggal: todayWita,
          waktuDatang: serverTimestamp(),
          lokasiDatang: VALID_ABSEN_LOKASI,
        }),
      );
    }
  });

  test('admin utama dapat membaca dan merekap absensi guru, tetapi tetap ditolak membuat absen, mengisi jam, atau menghapus tanpa log', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const adminUid = 'admin-utama-1';
    const guruUid = 'guru-target-1';
    const guruAbsenId = `${guruUid}_${todayWita}`;

    await seedSchoolLocation();
    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });
    await seedUser(guruUid, {
      namaLengkap: 'Guru Target, S.Pd.',
      email: 'gurutarget@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedAbsensi(guruAbsenId, {
      uid: guruUid,
      namaLengkap: 'Guru Target, S.Pd.',
      email: 'gurutarget@example.com',
      tanggal: todayWita,
    });

    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();

    const docSnap = await assertSucceeds(getDoc(doc(adminDb, 'absensi', guruAbsenId)));
    assert.equal(docSnap.exists(), true);

    const listAllSnap = await assertSucceeds(getDocs(collection(adminDb, 'absensi')));
    assert.equal(listAllSnap.size, 1);

    const recapSnap = await assertSucceeds(
      getDocs(
        query(collection(adminDb, 'absensi'), where('tanggal', '==', todayWita)),
      ),
    );
    assert.equal(recapSnap.size, 1);

    await assertFails(
      setDoc(doc(adminDb, 'absensi', `${adminUid}_${todayWita}`), {
        uid: adminUid,
        namaLengkap: 'Admin Utama',
        email: ADMIN_EMAIL,
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );
    await assertFails(
      updateDoc(doc(adminDb, 'absensi', guruAbsenId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );
    await assertFails(deleteDoc(doc(adminDb, 'absensi', guruAbsenId)));
  });

  test('guru active tidak dapat membaca absensi guru lain maupun list tanpa filter', async () => {
    const todayWita = formatWitaDateKey(new Date());
    await seedUser('guru-1', {
      namaLengkap: 'Guru Satu, S.Pd.',
      email: 'guru1@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedUser('guru-2', {
      namaLengkap: 'Guru Dua, S.Pd.',
      email: 'guru2@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedAbsensi(`guru-2_${todayWita}`, {
      uid: 'guru-2',
      namaLengkap: 'Guru Dua, S.Pd.',
      email: 'guru2@example.com',
      tanggal: todayWita,
    });

    const db = testEnv
      .authenticatedContext('guru-1', {
        email: 'guru1@example.com',
        email_verified: true,
      })
      .firestore();

    await assertFails(getDoc(doc(db, 'absensi', `guru-2_${todayWita}`)));
    await assertFails(
      getDocs(query(collection(db, 'absensi'), where('uid', '==', 'guru-2'))),
    );
    await assertFails(getDocs(collection(db, 'absensi')));
  });

  test('guru active dapat membuat absen dengan serverTimestamp, tanggal WITA, dan lokasi valid, serta ditolak bila memalsukan data', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const yesterdayWita = formatWitaDateKey(Date.now() - 24 * 60 * 60 * 1000);
    const uid = 'guru-create-1';
    const absenId = `${uid}_${todayWita}`;

    await seedSchoolLocation();
    await seedUser(uid, {
      namaLengkap: 'Hendra Wijaya, S.Pd.',
      email: 'hendra@example.com',
      role: 'guru',
      status: 'active',
    });

    const db = testEnv
      .authenticatedContext(uid, {
        email: 'hendra@example.com',
        email_verified: true,
      })
      .firestore();

    // Tanggal salah ditolak
    await assertFails(
      setDoc(doc(db, 'absensi', `${uid}_${yesterdayWita}`), {
        uid,
        namaLengkap: 'Hendra Wijaya, S.Pd.',
        email: 'hendra@example.com',
        tanggal: yesterdayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );

    // Jam HP palsu ditolak
    await assertFails(
      setDoc(doc(db, 'absensi', absenId), {
        uid,
        namaLengkap: 'Hendra Wijaya, S.Pd.',
        email: 'hendra@example.com',
        tanggal: todayWita,
        waktuDatang: Timestamp.fromMillis(Date.now() - 60000),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );

    // Field ekstra ditolak
    await assertFails(
      setDoc(doc(db, 'absensi', absenId), {
        uid,
        namaLengkap: 'Hendra Wijaya, S.Pd.',
        email: 'hendra@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
        lokasi: 'Palsu',
      }),
    );

    // Nama palsu ditolak
    await assertFails(
      setDoc(doc(db, 'absensi', absenId), {
        uid,
        namaLengkap: 'Nama Palsu, S.Pd.',
        email: 'hendra@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );

    // Absen sah diterima
    await assertSucceeds(
      setDoc(doc(db, 'absensi', absenId), {
        uid,
        namaLengkap: 'Hendra Wijaya, S.Pd.',
        email: 'hendra@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );
  });

  test('guru tidak dapat membuat absen dua kali pada tanggal yang sama, tidak dapat mengubah field datang, dan tidak dapat menghapus absensi', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const uid = 'guru-once-1';
    const absenId = `${uid}_${todayWita}`;

    await seedSchoolLocation();
    await seedUser(uid, {
      namaLengkap: 'Nurul Hidayah, S.Pd.',
      email: 'nurul@example.com',
      role: 'guru',
      status: 'active',
    });

    const db = testEnv
      .authenticatedContext(uid, {
        email: 'nurul@example.com',
        email_verified: true,
      })
      .firestore();

    await assertSucceeds(
      setDoc(doc(db, 'absensi', absenId), {
        uid,
        namaLengkap: 'Nurul Hidayah, S.Pd.',
        email: 'nurul@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );

    // Percobaan kedua di tanggal yang sama (create ulang / overwrite) ditolak
    await assertFails(
      setDoc(doc(db, 'absensi', absenId), {
        uid,
        namaLengkap: 'Nurul Hidayah, S.Pd.',
        email: 'nurul@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );

    // Mengubah field selain waktuPulang/lokasiPulang dan menghapus dokumen ditolak
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        namaLengkap: 'Nama Diubah',
      }),
    );
    await assertFails(deleteDoc(doc(db, 'absensi', absenId)));
  });

  test('Absen Pulang: guru active dapat mengisi waktuPulang dan lokasiPulang sekali di hari WITA yang sama, termasuk pada dokumen lama, dan ditolak bila melanggar syarat', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const yesterdayWita = formatWitaDateKey(Date.now() - 24 * 60 * 60 * 1000);
    const uid = 'guru-pulang-1';
    const absenId = `${uid}_${todayWita}`;
    const yesterdayAbsenId = `${uid}_${yesterdayWita}`;

    await seedSchoolLocation();
    await seedUser(uid, {
      namaLengkap: 'Dewi Lestari, S.Pd.',
      email: 'dewi@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedUser('guru-pulang-lain', {
      namaLengkap: 'Guru Lain, S.Pd.',
      email: 'gurulain@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedUser('guru-pulang-pending', {
      namaLengkap: 'Guru Pending, S.Pd.',
      email: 'pendingpulang@example.com',
      role: 'guru',
      status: 'pending',
    });
    await seedUser('admin-pulang', {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminBypassDb = ctx.firestore();
      // Dokumen tanpa lokasiDatang (kompatibilitas dokumen lama) tetap dapat diisi pulang
      await setDoc(doc(adminBypassDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Dewi Lestari, S.Pd.',
        email: 'dewi@example.com',
        tanggal: todayWita,
        waktuDatang: Timestamp.fromMillis(Date.now() - 60000),
      });
      await setDoc(doc(adminBypassDb, 'absensi', yesterdayAbsenId), {
        uid,
        namaLengkap: 'Dewi Lestari, S.Pd.',
        email: 'dewi@example.com',
        tanggal: yesterdayWita,
        waktuDatang: Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000),
      });
      await setDoc(doc(adminBypassDb, 'absensi', `guru-pulang-pending_${todayWita}`), {
        uid: 'guru-pulang-pending',
        namaLengkap: 'Guru Pending, S.Pd.',
        email: 'pendingpulang@example.com',
        tanggal: todayWita,
        waktuDatang: Timestamp.fromMillis(Date.now() - 60000),
      });
      await setDoc(doc(adminBypassDb, 'absensi', `admin-pulang_${todayWita}`), {
        uid: 'admin-pulang',
        namaLengkap: 'Admin Utama',
        email: ADMIN_EMAIL,
        tanggal: todayWita,
        waktuDatang: Timestamp.fromMillis(Date.now() - 60000),
      });
    });

    const db = testEnv
      .authenticatedContext(uid, {
        email: 'dewi@example.com',
        email_verified: true,
      })
      .firestore();

    // 1. Guru lain ditolak update waktuPulang & lokasiPulang milik Dewi
    const otherDb = testEnv
      .authenticatedContext('guru-pulang-lain', {
        email: 'gurulain@example.com',
        email_verified: true,
      })
      .firestore();
    await assertFails(
      updateDoc(doc(otherDb, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );

    // 2. Akun pending & admin ditolak update waktuPulang & lokasiPulang
    const pendingDb = testEnv
      .authenticatedContext('guru-pulang-pending', {
        email: 'pendingpulang@example.com',
        email_verified: true,
      })
      .firestore();
    await assertFails(
      updateDoc(doc(pendingDb, 'absensi', `guru-pulang-pending_${todayWita}`), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );

    const adminDb = testEnv
      .authenticatedContext('admin-pulang', {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();
    await assertFails(
      updateDoc(doc(adminDb, 'absensi', `admin-pulang_${todayWita}`), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );

    // 3. Jam HP palsu, field tambahan, dan ubah field lain bersama waktuPulang ditolak
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: Timestamp.fromMillis(Date.now() - 5000),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
        catatan: 'Pulang cepat',
      }),
    );
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
        namaLengkap: 'Nama Diubah',
      }),
    );

    // 4. Mengisi waktuPulang pada dokumen hari kemarin (lewat tengah malam WITA) ditolak
    await assertFails(
      updateDoc(doc(db, 'absensi', yesterdayAbsenId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );

    // 5. Absen pulang sah pada hari WITA yang sama diterima
    await assertSucceeds(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );

    // 6. Mengubah / mengisi ulang waktuPulang untuk kedua kalinya ditolak
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );
  });

  test('Cek lokasi Absen Datang & Pulang: ditolak bila lokasi sekolah belum diatur, lokasi tidak ada, akurasi > 100 m, jarak terlalu jauh, atau field lokasi tambahan', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const uid = 'guru-lokasi-check';
    const absenId = `${uid}_${todayWita}`;
    const alreadyCheckedInUid = 'guru-lokasi-pulang-check';
    const alreadyCheckedInId = `${alreadyCheckedInUid}_${todayWita}`;

    await seedUser(uid, {
      namaLengkap: 'Rina Marlina, S.Pd.',
      email: 'rina@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedUser(alreadyCheckedInUid, {
      namaLengkap: 'Budi Santoso, S.Pd.',
      email: 'budi.lokasi@example.com',
      role: 'guru',
      status: 'active',
    });
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      await setDoc(doc(bypassDb, 'absensi', alreadyCheckedInId), {
        uid: alreadyCheckedInUid,
        namaLengkap: 'Budi Santoso, S.Pd.',
        email: 'budi.lokasi@example.com',
        tanggal: todayWita,
        waktuDatang: Timestamp.fromMillis(Date.now() - 60000),
        lokasiDatang: VALID_ABSEN_LOKASI,
      });
    });

    const guruDb = testEnv
      .authenticatedContext(uid, {
        email: 'rina@example.com',
        email_verified: true,
      })
      .firestore();
    const pulangGuruDb = testEnv
      .authenticatedContext(alreadyCheckedInUid, {
        email: 'budi.lokasi@example.com',
        email_verified: true,
      })
      .firestore();

    // 1. Lokasi sekolah belum diatur -> Datang dan Pulang ditolak
    await assertFails(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Rina Marlina, S.Pd.',
        email: 'rina@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );
    await assertFails(
      updateDoc(doc(pulangGuruDb, 'absensi', alreadyCheckedInId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );

    // 2. Setelah lokasi sekolah diatur (radius ceklok 15 m):
    await seedSchoolLocation(DEFAULT_SCHOOL_LAT, DEFAULT_SCHOOL_LNG, 15);

    // 2a. Datang tanpa lokasiDatang ditolak
    await assertFails(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Rina Marlina, S.Pd.',
        email: 'rina@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
      }),
    );

    // 2b. Datang dengan akurasi > 25 m atau negatif ditolak
    await assertFails(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Rina Marlina, S.Pd.',
        email: 'rina@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: {
          lat: DEFAULT_SCHOOL_LAT,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 26,
        },
      }),
    );
    await assertFails(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Rina Marlina, S.Pd.',
        email: 'rina@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: {
          lat: DEFAULT_SCHOOL_LAT,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 101,
        },
      }),
    );
    await assertFails(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Rina Marlina, S.Pd.',
        email: 'rina@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: {
          lat: DEFAULT_SCHOOL_LAT,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: -1,
        },
      }),
    );

    // 2c. Datang dengan akurasi baik 10 m tetapi jarak di luar radius ceklok (~20 m > 15 m) ditolak
    await assertFails(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Rina Marlina, S.Pd.',
        email: 'rina@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: {
          lat: DEFAULT_SCHOOL_LAT + 0.00018,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 10,
        },
      }),
    );

    // 2d. Datang dengan field lokasi tambahan ditolak
    await assertFails(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Rina Marlina, S.Pd.',
        email: 'rina@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: {
          lat: DEFAULT_SCHOOL_LAT,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 12,
          mocked: false,
        },
      }),
    );

    // 2e. Datang tepat batas akurasi 25 m & dalam radius ceklok (~12 m <= 15 m) diterima
    await assertSucceeds(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid,
        namaLengkap: 'Rina Marlina, S.Pd.',
        email: 'rina@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: {
          lat: DEFAULT_SCHOOL_LAT + 0.000108,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 25,
        },
      }),
    );

    // 3a. Pulang tanpa lokasiPulang ditolak
    await assertFails(
      updateDoc(doc(pulangGuruDb, 'absensi', alreadyCheckedInId), {
        waktuPulang: serverTimestamp(),
      }),
    );

    // 3b. Pulang dengan akurasi > 25 m ditolak
    await assertFails(
      updateDoc(doc(pulangGuruDb, 'absensi', alreadyCheckedInId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: {
          lat: DEFAULT_SCHOOL_LAT,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 26,
        },
      }),
    );
    await assertFails(
      updateDoc(doc(pulangGuruDb, 'absensi', alreadyCheckedInId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: {
          lat: DEFAULT_SCHOOL_LAT,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 125,
        },
      }),
    );

    // 3c. Pulang dengan akurasi baik 10 m tetapi jarak di luar radius ceklok (~20 m > 15 m) ditolak
    await assertFails(
      updateDoc(doc(pulangGuruDb, 'absensi', alreadyCheckedInId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: {
          lat: DEFAULT_SCHOOL_LAT - 0.00018,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 10,
        },
      }),
    );

    // 3d. Pulang dengan field lokasi tambahan ditolak
    await assertFails(
      updateDoc(doc(pulangGuruDb, 'absensi', alreadyCheckedInId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: {
          lat: DEFAULT_SCHOOL_LAT,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 15,
          catatan: 'tambahan',
        },
      }),
    );

    // 3e. Pulang mencoba mengubah lokasiDatang ditolak
    await assertFails(
      updateDoc(doc(pulangGuruDb, 'absensi', alreadyCheckedInId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
        lokasiDatang: {
          lat: DEFAULT_SCHOOL_LAT,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 5,
        },
      }),
    );

    // 3f. Pulang sah (~12 m <= 15 m, akurasi 10 m <= 25 m) diterima
    await assertSucceeds(
      updateDoc(doc(pulangGuruDb, 'absensi', alreadyCheckedInId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: {
          lat: DEFAULT_SCHOOL_LAT + 0.000108,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 10,
        },
      }),
    );
  });

  test('penyesuaian tahap awal radius 50 m: jarak 10 m, 30 m, 50 m diterima; > 50 m dan akurasi > 25 m ditolak untuk Datang & Pulang; koordinat tidak berubah saat radius diperbarui', async () => {
    const adminUid = 'admin-radius-50';
    const uidDatang10 = 'guru-r50-10';
    const uidDatang30 = 'guru-r50-30';
    const uidDatang50 = 'guru-r50-50';
    const uidDatangOver = 'guru-r50-over';
    const uidPulang50 = 'guru-r50-pulang';
    const todayWita = formatWitaDateKey(new Date());

    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });
    for (const item of [
      { uid: uidDatang10, email: 'g10@example.com', name: 'Guru Sepuluh' },
      { uid: uidDatang30, email: 'g30@example.com', name: 'Guru Tiga Puluh' },
      { uid: uidDatang50, email: 'g50@example.com', name: 'Guru Lima Puluh' },
      { uid: uidDatangOver, email: 'gover@example.com', name: 'Guru Luar Area' },
      { uid: uidPulang50, email: 'gpulang@example.com', name: 'Guru Pulang 50' },
    ]) {
      await seedUser(item.uid, {
        namaLengkap: item.name,
        email: item.email,
        role: 'guru',
        status: 'active',
      });
    }

    await seedSchoolLocation(DEFAULT_SCHOOL_LAT, DEFAULT_SCHOOL_LNG, 15);
    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();

    // Admin memperbarui radius ke 50 m sambil mempertahankan koordinat sekolah lama
    await assertSucceeds(
      setDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah'), {
        lat: DEFAULT_SCHOOL_LAT,
        lng: DEFAULT_SCHOOL_LNG,
        radiusMeter: 50,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );
    const updatedLocSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah')),
    );
    assert.equal(updatedLocSnap.data()?.lat, DEFAULT_SCHOOL_LAT);
    assert.equal(updatedLocSnap.data()?.lng, DEFAULT_SCHOOL_LNG);
    assert.equal(updatedLocSnap.data()?.radiusMeter, 50);

    // Seed satu absen datang untuk menguji Absen Pulang pada 10/30/50 m dan > 50 m
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const rootDb = context.firestore();
      await setDoc(doc(rootDb, 'absensi', `${uidPulang50}_${todayWita}`), {
        uid: uidPulang50,
        namaLengkap: 'Guru Pulang 50',
        email: 'gpulang@example.com',
        tanggal: todayWita,
        waktuDatang: Timestamp.now(),
        lokasiDatang: {
          lat: DEFAULT_SCHOOL_LAT + 0.0002697,
          lng: DEFAULT_SCHOOL_LNG,
          akurasiMeter: 12,
        },
      });
    });

    const db10 = testEnv
      .authenticatedContext(uidDatang10, { email: 'g10@example.com', email_verified: true })
      .firestore();
    const db30 = testEnv
      .authenticatedContext(uidDatang30, { email: 'g30@example.com', email_verified: true })
      .firestore();
    const db50 = testEnv
      .authenticatedContext(uidDatang50, { email: 'g50@example.com', email_verified: true })
      .firestore();
    const dbOver = testEnv
      .authenticatedContext(uidDatangOver, { email: 'gover@example.com', email_verified: true })
      .firestore();
    const dbPulang = testEnv
      .authenticatedContext(uidPulang50, { email: 'gpulang@example.com', email_verified: true })
      .firestore();

    // Datang pada 10 m, 30 m, dan batas 50 m diterima; > 50 m dan akurasi > 25 m ditolak
    await assertSucceeds(
      setDoc(doc(db10, 'absensi', `${uidDatang10}_${todayWita}`), {
        uid: uidDatang10,
        namaLengkap: 'Guru Sepuluh',
        email: 'g10@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: { lat: DEFAULT_SCHOOL_LAT + 0.0000899, lng: DEFAULT_SCHOOL_LNG, akurasiMeter: 15 },
      }),
    );
    await assertSucceeds(
      setDoc(doc(db30, 'absensi', `${uidDatang30}_${todayWita}`), {
        uid: uidDatang30,
        namaLengkap: 'Guru Tiga Puluh',
        email: 'g30@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: { lat: DEFAULT_SCHOOL_LAT + 0.0002697, lng: DEFAULT_SCHOOL_LNG, akurasiMeter: 20 },
      }),
    );
    await assertSucceeds(
      setDoc(doc(db50, 'absensi', `${uidDatang50}_${todayWita}`), {
        uid: uidDatang50,
        namaLengkap: 'Guru Lima Puluh',
        email: 'g50@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: { lat: DEFAULT_SCHOOL_LAT + 0.00044966, lng: DEFAULT_SCHOOL_LNG, akurasiMeter: 25 },
      }),
    );
    await assertFails(
      setDoc(doc(dbOver, 'absensi', `${uidDatangOver}_${todayWita}`), {
        uid: uidDatangOver,
        namaLengkap: 'Guru Luar Area',
        email: 'gover@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: { lat: DEFAULT_SCHOOL_LAT + 0.0005, lng: DEFAULT_SCHOOL_LNG, akurasiMeter: 10 },
      }),
    );
    await assertFails(
      setDoc(doc(dbOver, 'absensi', `${uidDatangOver}_${todayWita}`), {
        uid: uidDatangOver,
        namaLengkap: 'Guru Luar Area',
        email: 'gover@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: { lat: DEFAULT_SCHOOL_LAT + 0.0000899, lng: DEFAULT_SCHOOL_LNG, akurasiMeter: 26 },
      }),
    );

    // Pulang pada > 50 m dan akurasi > 25 m ditolak; batas 50 m diterima
    await assertFails(
      updateDoc(doc(dbPulang, 'absensi', `${uidPulang50}_${todayWita}`), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: { lat: DEFAULT_SCHOOL_LAT + 0.0005, lng: DEFAULT_SCHOOL_LNG, akurasiMeter: 10 },
      }),
    );
    await assertFails(
      updateDoc(doc(dbPulang, 'absensi', `${uidPulang50}_${todayWita}`), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: { lat: DEFAULT_SCHOOL_LAT + 0.0000899, lng: DEFAULT_SCHOOL_LNG, akurasiMeter: 26 },
      }),
    );
    await assertSucceeds(
      updateDoc(doc(dbPulang, 'absensi', `${uidPulang50}_${todayWita}`), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: { lat: DEFAULT_SCHOOL_LAT + 0.00044966, lng: DEFAULT_SCHOOL_LNG, akurasiMeter: 15 },
      }),
    );
  });
});

describe('Firestore Security Rules Runtime: /users/{userId} - Kontrol Update Guru Pending & Rejected', () => {
  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  test("guru pending dan status lama 'menunggu' ditolak mengubah nama sendiri, akun lain, maupun field sensitif", async () => {
    const pendingUid = 'guru-pending-blocked-edit';
    const legacyUid = 'guru-menunggu-blocked-edit';

    await seedUser(pendingUid, {
      namaLengkap: 'Ahmad Salah Ketik',
      email: 'ahmadpending@example.com',
      role: 'guru',
      status: 'pending',
    });
    await seedUser(legacyUid, {
      namaLengkap: 'Hasan Menunggu',
      email: 'hasanmenunggu@example.com',
      role: 'guru',
      status: 'menunggu',
    });

    const pendingDb = testEnv
      .authenticatedContext(pendingUid, {
        email: 'ahmadpending@example.com',
        email_verified: true,
      })
      .firestore();

    // Guru pending ditolak saat mengubah namaLengkap
    await assertFails(
      updateDoc(doc(pendingDb, 'users', pendingUid), {
        namaLengkap: 'Ahmad Fauzi, S.Pd.',
        updatedAt: serverTimestamp(),
      }),
    );

    // Guru pending ditolak mengubah akun orang lain atau memalsukan status/role
    await assertFails(
      updateDoc(doc(pendingDb, 'users', legacyUid), {
        namaLengkap: 'Diubah Orang Lain',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(pendingDb, 'users', pendingUid), {
        status: 'active',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(pendingDb, 'users', pendingUid), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      }),
    );

    // Guru berstatus lama 'menunggu' juga ditolak saat mengubah namaLengkap
    const legacyDb = testEnv
      .authenticatedContext(legacyUid, {
        email: 'hasanmenunggu@example.com',
        email_verified: true,
      })
      .firestore();

    await assertFails(
      updateDoc(doc(legacyDb, 'users', legacyUid), {
        namaLengkap: 'Drs. Hasan Basri',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  test('guru rejected tetap berhasil memperbaiki nama dan mengajukan ulang secara atomik dengan statusHistory resubmit, lalu dapat disetujui admin', async () => {
    const rejectedUid = 'guru-rejected-resubmit-1';
    const adminUid = 'admin-utama-approve';

    await seedUser(rejectedUid, {
      namaLengkap: 'Rina',
      email: 'rina.rejected@example.com',
      role: 'guru',
      status: 'rejected',
    });
    await seedUser('guru-active', {
      namaLengkap: 'Guru Active',
      email: 'active@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedUser('guru-blocked', {
      namaLengkap: 'Guru Blocked',
      email: 'blocked@example.com',
      role: 'guru',
      status: 'blocked',
    });
    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });

    const rejectedDb = testEnv
      .authenticatedContext(rejectedUid, {
        email: 'rina.rejected@example.com',
        email_verified: true,
      })
      .firestore();

    // Guru rejected ditolak mengubah nama saja tanpa alur resubmit atomik
    await assertFails(
      updateDoc(doc(rejectedDb, 'users', rejectedUid), {
        namaLengkap: 'Rina Tanpa Resubmit, S.Pd.',
        updatedAt: serverTimestamp(),
      }),
    );

    // Alur resmi rejected -> pending atomik dengan statusHistory actionType 'resubmit' berhasil
    const resubmitHistoryRef = doc(collection(rejectedDb, 'statusHistory'));
    const resubmitBatch = writeBatch(rejectedDb);
    resubmitBatch.update(doc(rejectedDb, 'users', rejectedUid), {
      namaLengkap: 'Rina Perbaikan, S.Pd.',
      status: 'pending',
      statusReason: '',
      lastHistoryId: resubmitHistoryRef.id,
      statusUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    resubmitBatch.set(resubmitHistoryRef, {
      targetUid: rejectedUid,
      targetName: 'Rina Perbaikan, S.Pd.',
      targetEmail: 'rina.rejected@example.com',
      previousStatus: 'rejected',
      newStatus: 'pending',
      actionType: 'resubmit',
      reason: 'Data diperbaiki dan diajukan ulang oleh guru',
      changedByUid: rejectedUid,
      changedByEmail: 'rina.rejected@example.com',
      changedAt: serverTimestamp(),
    });
    await assertSucceeds(resubmitBatch.commit());

    const updatedSnap = await assertSucceeds(
      getDoc(doc(rejectedDb, 'users', rejectedUid)),
    );
    assert.equal(updatedSnap.data()?.namaLengkap, 'Rina Perbaikan, S.Pd.');
    assert.equal(updatedSnap.data()?.status, 'pending');

    // Setelah kembali menjadi pending, guru tidak bisa mengedit nama langsung lagi
    await assertFails(
      updateDoc(doc(rejectedDb, 'users', rejectedUid), {
        namaLengkap: 'Rina Diubah Saat Pending',
        updatedAt: serverTimestamp(),
      }),
    );

    // Admin tetap dapat menyetujui akun memakai nama hasil perbaikan
    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();
    const approveHistoryRef = doc(collection(adminDb, 'statusHistory'));
    const approveBatch = writeBatch(adminDb);
    approveBatch.update(doc(adminDb, 'users', rejectedUid), {
      status: 'active',
      statusReason: '',
      reviewedByUid: adminUid,
      reviewedByEmail: ADMIN_EMAIL,
      lastHistoryId: approveHistoryRef.id,
      statusUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    approveBatch.set(approveHistoryRef, {
      targetUid: rejectedUid,
      targetName: 'Rina Perbaikan, S.Pd.',
      targetEmail: 'rina.rejected@example.com',
      previousStatus: 'pending',
      newStatus: 'active',
      actionType: 'approve',
      reason: 'Pendaftaran disetujui oleh admin utama',
      changedByUid: adminUid,
      changedByEmail: ADMIN_EMAIL,
      changedAt: serverTimestamp(),
    });
    await assertSucceeds(approveBatch.commit());

    // Active dan blocked tetap ditolak mengedit profilnya sendiri
    for (const item of [
      { uid: 'guru-active', email: 'active@example.com' },
      { uid: 'guru-blocked', email: 'blocked@example.com' },
    ]) {
      const ctxDb = testEnv
        .authenticatedContext(item.uid, {
          email: item.email,
          email_verified: true,
        })
        .firestore();
      await assertFails(
        updateDoc(doc(ctxDb, 'users', item.uid), {
          namaLengkap: 'Percobaan Edit Langsung',
          updatedAt: serverTimestamp(),
        }),
      );
    }
  });
});

describe('Firestore Security Rules Runtime: Koreksi Absensi Admin & /absensiLog/{logId}', () => {
  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  test('admin utama dapat melakukan hapus_jam_pulang & hapus_absen secara atomik dengan /absensiLog, dan membaca riwayat koreksi', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const adminUid = 'admin-koreksi-1';
    const guruUid = 'guru-koreksi-1';
    const legacyGuruUid = 'guru-koreksi-legacy';
    const absenId = `${guruUid}_${todayWita}`;
    const legacyAbsenId = `${legacyGuruUid}_${todayWita}`;
    const waktuDatangAsal = Timestamp.fromMillis(Date.now() - 3600000);
    const waktuPulangAsal = Timestamp.fromMillis(Date.now() - 60000);

    await seedSchoolLocation();
    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });
    await seedUser(guruUid, {
      namaLengkap: 'Ahmad Fauzi, S.Pd.',
      email: 'ahmadkoreksi@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedUser(legacyGuruUid, {
      namaLengkap: 'Guru Lama Koreksi',
      email: 'gurulamakoreksi@example.com',
      role: 'guru',
      status: 'active',
    });

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      await setDoc(doc(bypassDb, 'absensi', absenId), {
        uid: guruUid,
        namaLengkap: 'Ahmad Fauzi, S.Pd.',
        email: 'ahmadkoreksi@example.com',
        tanggal: todayWita,
        waktuDatang: waktuDatangAsal,
        lokasiDatang: VALID_ABSEN_LOKASI,
        waktuPulang: waktuPulangAsal,
        lokasiPulang: VALID_ABSEN_LOKASI,
      });
      await setDoc(doc(bypassDb, 'absensi', legacyAbsenId), {
        uid: legacyGuruUid,
        namaLengkap: 'Guru Lama Koreksi',
        email: 'gurulamakoreksi@example.com',
        tanggal: todayWita,
        waktuDatang: waktuDatangAsal,
        waktuPulang: waktuPulangAsal,
      });
    });

    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();
    const guruDb = testEnv
      .authenticatedContext(guruUid, {
        email: 'ahmadkoreksi@example.com',
        email_verified: true,
      })
      .firestore();

    // 1a. Admin ditolak menghapus waktuPulang saja tanpa menghapus lokasiPulang pada dokumen baru
    const pulangLogId = `${absenId}_p_${waktuPulangAsal.toMillis()}`;
    const partialBatch = writeBatch(adminDb);
    partialBatch.update(doc(adminDb, 'absensi', absenId), {
      waktuPulang: deleteField(),
    });
    partialBatch.set(doc(adminDb, 'absensiLog', pulangLogId), {
      absenId,
      targetUid: guruUid,
      targetName: 'Ahmad Fauzi, S.Pd.',
      targetEmail: 'ahmadkoreksi@example.com',
      tanggal: todayWita,
      jenis: 'hapus_jam_pulang',
      waktuDatangAsal,
      waktuPulangAsal,
      alasan: 'Mencoba hapus waktuPulang saja',
      dikoreksiOlehUid: adminUid,
      dikoreksiOlehEmail: ADMIN_EMAIL,
      dikoreksiPada: serverTimestamp(),
    });
    await assertFails(partialBatch.commit());

    // 1b. Koreksi hapus_jam_pulang atomik dengan ID deterministik _p_ (menghapus waktuPulang & lokasiPulang sekaligus)
    const batchHapusPulang = writeBatch(adminDb);
    batchHapusPulang.update(doc(adminDb, 'absensi', absenId), {
      waktuPulang: deleteField(),
      lokasiPulang: deleteField(),
    });
    batchHapusPulang.set(doc(adminDb, 'absensiLog', pulangLogId), {
      absenId,
      targetUid: guruUid,
      targetName: 'Ahmad Fauzi, S.Pd.',
      targetEmail: 'ahmadkoreksi@example.com',
      tanggal: todayWita,
      jenis: 'hapus_jam_pulang',
      waktuDatangAsal,
      waktuPulangAsal,
      alasan: 'Guru keliru menekan tombol pulang lebih awal',
      dikoreksiOlehUid: adminUid,
      dikoreksiOlehEmail: ADMIN_EMAIL,
      dikoreksiPada: serverTimestamp(),
    });
    await assertSucceeds(batchHapusPulang.commit());

    const afterHapusPulangSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'absensi', absenId)),
    );
    assert.equal(afterHapusPulangSnap.exists(), true);
    assert.equal(afterHapusPulangSnap.data()?.waktuPulang, undefined);
    assert.equal(afterHapusPulangSnap.data()?.lokasiPulang, undefined);
    assert.deepEqual(afterHapusPulangSnap.data()?.lokasiDatang, VALID_ABSEN_LOKASI);

    // 1c. Koreksi hapus_jam_pulang juga kompatibel dengan dokumen lama tanpa lokasiDatang/lokasiPulang
    const legacyPulangLogId = `${legacyAbsenId}_p_${waktuPulangAsal.toMillis()}`;
    const legacyBatchHapusPulang = writeBatch(adminDb);
    legacyBatchHapusPulang.update(doc(adminDb, 'absensi', legacyAbsenId), {
      waktuPulang: deleteField(),
      lokasiPulang: deleteField(),
    });
    legacyBatchHapusPulang.set(doc(adminDb, 'absensiLog', legacyPulangLogId), {
      absenId: legacyAbsenId,
      targetUid: legacyGuruUid,
      targetName: 'Guru Lama Koreksi',
      targetEmail: 'gurulamakoreksi@example.com',
      tanggal: todayWita,
      jenis: 'hapus_jam_pulang',
      waktuDatangAsal,
      waktuPulangAsal,
      alasan: 'Koreksi jam pulang dokumen lama',
      dikoreksiOlehUid: adminUid,
      dikoreksiOlehEmail: ADMIN_EMAIL,
      dikoreksiPada: serverTimestamp(),
    });
    await assertSucceeds(legacyBatchHapusPulang.commit());

    // Guru dapat mencatat absen pulang lagi hari itu dengan lokasiPulang valid
    await assertSucceeds(
      updateDoc(doc(guruDb, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: VALID_ABSEN_LOKASI,
      }),
    );

    // 2. Koreksi hapus_absen atomik dengan ID deterministik _d_ (termasuk waktuPulangAsal timestamp)
    const reloadedSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'absensi', absenId)),
    );
    const latestPulangTs = reloadedSnap.data()?.waktuPulang as Timestamp;
    const deleteLogId = `${absenId}_d_${waktuDatangAsal.toMillis()}`;
    const batchHapusAbsen = writeBatch(adminDb);
    batchHapusAbsen.delete(doc(adminDb, 'absensi', absenId));
    batchHapusAbsen.set(doc(adminDb, 'absensiLog', deleteLogId), {
      absenId,
      targetUid: guruUid,
      targetName: 'Ahmad Fauzi, S.Pd.',
      targetEmail: 'ahmadkoreksi@example.com',
      tanggal: todayWita,
      jenis: 'hapus_absen',
      waktuDatangAsal,
      waktuPulangAsal: latestPulangTs,
      alasan: 'Data uji coba absensi hari ini perlu dihapus',
      dikoreksiOlehUid: adminUid,
      dikoreksiOlehEmail: ADMIN_EMAIL,
      dikoreksiPada: serverTimestamp(),
    });
    await assertSucceeds(batchHapusAbsen.commit());

    const deletedAbsenSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'absensi', absenId)),
    );
    assert.equal(deletedAbsenSnap.exists(), false);

    // Guru dapat absen datang lagi pada hari yang sama setelah dokumen absensinya dihapus admin
    await assertSucceeds(
      setDoc(doc(guruDb, 'absensi', absenId), {
        uid: guruUid,
        namaLengkap: 'Ahmad Fauzi, S.Pd.',
        email: 'ahmadkoreksi@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: VALID_ABSEN_LOKASI,
      }),
    );

    // Admin dapat membaca & melist riwayat /absensiLog
    const logsSnap = await assertSucceeds(
      getDocs(
        query(collection(adminDb, 'absensiLog'), where('tanggal', '==', todayWita)),
      ),
    );
    assert.equal(logsSnap.size, 3);
  });

  test('skenario ditolak: guru menghapus absen, admin hapus tanpa log, log alasan kosong, ubah/hapus log, admin buat absen', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const adminUid = 'admin-koreksi-deny';
    const guruUid = 'guru-koreksi-deny';
    const absenId = `${guruUid}_${todayWita}`;
    const waktuDatangAsal = Timestamp.fromMillis(Date.now() - 3600000);
    const waktuPulangAsal = Timestamp.fromMillis(Date.now() - 60000);

    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });
    await seedUser(guruUid, {
      namaLengkap: 'Siti Aminah, M.Pd.',
      email: 'sitikoreksi@example.com',
      role: 'guru',
      status: 'active',
    });

    const existingLogId = `${absenId}_existing_log`;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      await setDoc(doc(bypassDb, 'absensi', absenId), {
        uid: guruUid,
        namaLengkap: 'Siti Aminah, M.Pd.',
        email: 'sitikoreksi@example.com',
        tanggal: todayWita,
        waktuDatang: waktuDatangAsal,
        waktuPulang: waktuPulangAsal,
      });
      await setDoc(doc(bypassDb, 'absensiLog', existingLogId), {
        absenId,
        targetUid: guruUid,
        targetName: 'Siti Aminah, M.Pd.',
        targetEmail: 'sitikoreksi@example.com',
        tanggal: todayWita,
        jenis: 'hapus_jam_pulang',
        waktuDatangAsal,
        waktuPulangAsal,
        alasan: 'Catatan koreksi terdahulu',
        dikoreksiOlehUid: adminUid,
        dikoreksiOlehEmail: ADMIN_EMAIL,
        dikoreksiPada: waktuPulangAsal,
      });
    });

    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();
    const guruDb = testEnv
      .authenticatedContext(guruUid, {
        email: 'sitikoreksi@example.com',
        email_verified: true,
      })
      .firestore();

    // 1. Guru ditolak menghapus absensinya (baik langsung maupun mencoba menyertakan log)
    await assertFails(deleteDoc(doc(guruDb, 'absensi', absenId)));
    const guruDeleteBatch = writeBatch(guruDb);
    guruDeleteBatch.delete(doc(guruDb, 'absensi', absenId));
    guruDeleteBatch.set(
      doc(guruDb, 'absensiLog', `${absenId}_d_${waktuDatangAsal.toMillis()}`),
      {
        absenId,
        targetUid: guruUid,
        targetName: 'Siti Aminah, M.Pd.',
        targetEmail: 'sitikoreksi@example.com',
        tanggal: todayWita,
        jenis: 'hapus_absen',
        waktuDatangAsal,
        waktuPulangAsal,
        alasan: 'Guru mencoba hapus sendiri',
        dikoreksiOlehUid: guruUid,
        dikoreksiOlehEmail: 'sitikoreksi@example.com',
        dikoreksiPada: serverTimestamp(),
      },
    );
    await assertFails(guruDeleteBatch.commit());

    // 2. Admin ditolak menghapus absensi tanpa log dan menghapus jam pulang tanpa log
    await assertFails(deleteDoc(doc(adminDb, 'absensi', absenId)));
    await assertFails(
      updateDoc(doc(adminDb, 'absensi', absenId), {
        waktuPulang: deleteField(),
      }),
    );

    // 3. Log dengan alasan kosong atau < 3 karakter ditolak
    for (const badReason of ['', 'ab']) {
      const badReasonBatch = writeBatch(adminDb);
      badReasonBatch.delete(doc(adminDb, 'absensi', absenId));
      badReasonBatch.set(
        doc(adminDb, 'absensiLog', `${absenId}_d_${waktuDatangAsal.toMillis()}`),
        {
          absenId,
          targetUid: guruUid,
          targetName: 'Siti Aminah, M.Pd.',
          targetEmail: 'sitikoreksi@example.com',
          tanggal: todayWita,
          jenis: 'hapus_absen',
          waktuDatangAsal,
          waktuPulangAsal,
          alasan: badReason,
          dikoreksiOlehUid: adminUid,
          dikoreksiOlehEmail: ADMIN_EMAIL,
          dikoreksiPada: serverTimestamp(),
        },
      );
      await assertFails(badReasonBatch.commit());
    }

    // 4. Mengubah atau menghapus dokumen /absensiLog ditolak bagi siapa pun (termasuk admin)
    await assertFails(
      updateDoc(doc(adminDb, 'absensiLog', existingLogId), {
        alasan: 'Alasan diubah diam-diam',
      }),
    );
    await assertFails(deleteDoc(doc(adminDb, 'absensiLog', existingLogId)));
    await assertFails(deleteDoc(doc(guruDb, 'absensiLog', existingLogId)));

    // Guru juga ditolak membaca atau membuat /absensiLog
    await assertFails(getDoc(doc(guruDb, 'absensiLog', existingLogId)));
    await assertFails(getDocs(collection(guruDb, 'absensiLog')));

    // 5. Admin ditolak membuat dokumen absensi atau mengisi waktuPulang guru
    await assertFails(
      setDoc(doc(adminDb, 'absensi', `${adminUid}_${todayWita}`), {
        uid: adminUid,
        namaLengkap: 'Admin Utama',
        email: ADMIN_EMAIL,
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(adminDb, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
      }),
    );
  });
});

describe('Firestore Security Rules Runtime: Pengaturan Lokasi Sekolah /pengaturan/{docId}', () => {
  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  test('admin utama dapat membuat, memperbarui, dan membaca /pengaturan/lokasiSekolah; guru active dapat membaca (get)', async () => {
    const adminUid = 'admin-lokasi-1';
    const guruActiveUid = 'guru-lokasi-active';

    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });
    await seedUser(guruActiveUid, {
      namaLengkap: 'Ahmad Fauzi, S.Pd.',
      email: 'ahmadlokasi@example.com',
      role: 'guru',
      status: 'active',
    });

    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();
    const guruActiveDb = testEnv
      .authenticatedContext(guruActiveUid, {
        email: 'ahmadlokasi@example.com',
        email_verified: true,
      })
      .firestore();

    // Admin create /pengaturan/lokasiSekolah dengan tepat 6 field (batas minimal radius 15 m)
    await assertSucceeds(
      setDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah'), {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 15,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );

    // Admin dan guru berstatus 'active' dapat membaca (get) lokasiSekolah
    const adminSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah')),
    );
    assert.equal(adminSnap.data()?.radiusMeter, 15);

    const guruSnap = await assertSucceeds(
      getDoc(doc(guruActiveDb, 'pengaturan', 'lokasiSekolah')),
    );
    assert.equal(guruSnap.data()?.lat, -8.583069);

    // Admin dapat memperbarui /pengaturan/lokasiSekolah
    await assertSucceeds(
      setDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah'), {
        lat: -8.5841,
        lng: 116.1172,
        radiusMeter: 200,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );
  });

  test('skenario ditolak: list, hapus, docId lain, non-active/unverified, non-admin tulis, koordinat/radius invalid, field ekstra', async () => {
    const adminUid = 'admin-lokasi-deny';
    const guruActiveUid = 'guru-lokasi-active-2';
    const guruPendingUid = 'guru-lokasi-pending';
    const guruRejectedUid = 'guru-lokasi-rejected';
    const guruBlockedUid = 'guru-lokasi-blocked';
    const guruLegacyAktifUid = 'guru-lokasi-legacy';

    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });
    await seedUser(guruActiveUid, {
      namaLengkap: 'Guru Active',
      email: 'active.loc@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedUser(guruPendingUid, {
      namaLengkap: 'Guru Pending',
      email: 'pending.loc@example.com',
      role: 'guru',
      status: 'pending',
    });
    await seedUser(guruRejectedUid, {
      namaLengkap: 'Guru Rejected',
      email: 'rejected.loc@example.com',
      role: 'guru',
      status: 'rejected',
    });
    await seedUser(guruBlockedUid, {
      namaLengkap: 'Guru Blocked',
      email: 'blocked.loc@example.com',
      role: 'guru',
      status: 'blocked',
    });
    await seedUser(guruLegacyAktifUid, {
      namaLengkap: 'Guru Legacy Aktif',
      email: 'legacy.loc@example.com',
      role: 'guru',
      status: 'aktif',
    });

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const bypassDb = ctx.firestore();
      await setDoc(doc(bypassDb, 'pengaturan', 'lokasiSekolah'), {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 150,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: Timestamp.now(),
      });
    });

    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();
    const guruActiveDb = testEnv
      .authenticatedContext(guruActiveUid, {
        email: 'active.loc@example.com',
        email_verified: true,
      })
      .firestore();
    const unverifiedActiveDb = testEnv
      .authenticatedContext(guruActiveUid, {
        email: 'active.loc@example.com',
        email_verified: false,
      })
      .firestore();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    // 1. Pembacaan oleh unauth, unverified, user tanpa profil, dan status selain 'active' ditolak
    await assertFails(getDoc(doc(unauthDb, 'pengaturan', 'lokasiSekolah')));
    await assertFails(
      getDoc(doc(unverifiedActiveDb, 'pengaturan', 'lokasiSekolah')),
    );
    const noProfileDb = testEnv
      .authenticatedContext('tanpa-profil', {
        email: 'noprofile@example.com',
        email_verified: true,
      })
      .firestore();
    await assertFails(getDoc(doc(noProfileDb, 'pengaturan', 'lokasiSekolah')));

    for (const item of [
      { uid: guruPendingUid, email: 'pending.loc@example.com' },
      { uid: guruRejectedUid, email: 'rejected.loc@example.com' },
      { uid: guruBlockedUid, email: 'blocked.loc@example.com' },
      { uid: guruLegacyAktifUid, email: 'legacy.loc@example.com' },
    ]) {
      const dbCtx = testEnv
        .authenticatedContext(item.uid, {
          email: item.email,
          email_verified: true,
        })
        .firestore();
      await assertFails(getDoc(doc(dbCtx, 'pengaturan', 'lokasiSekolah')));
    }

    // 2. List koleksi /pengaturan ditolak untuk siapa pun termasuk admin
    await assertFails(getDocs(collection(adminDb, 'pengaturan')));
    await assertFails(getDocs(collection(guruActiveDb, 'pengaturan')));

    // 3. Dokumen lain di /pengaturan selain 'lokasiSekolah' ditolak untuk baca & tulis
    await assertFails(getDoc(doc(adminDb, 'pengaturan', 'lain')));
    await assertFails(
      setDoc(doc(adminDb, 'pengaturan', 'lain'), {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 150,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );

    // 4. Non-admin (guru active) ditolak menulis /pengaturan/lokasiSekolah
    await assertFails(
      setDoc(doc(guruActiveDb, 'pengaturan', 'lokasiSekolah'), {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 150,
        diaturOlehUid: guruActiveUid,
        diaturOlehEmail: 'active.loc@example.com',
        diaturPada: serverTimestamp(),
      }),
    );

    // 5. Validasi nilai lat, lng, radiusMeter, field ekstra, dan identitas/waktu server
    const invalidPayloads: Record<string, unknown>[] = [
      {
        lat: -91,
        lng: 116.116543,
        radiusMeter: 150,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      },
      {
        lat: -8.583069,
        lng: 181,
        radiusMeter: 150,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      },
      {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 14,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      },
      {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 501,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      },
      {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 150,
        accuracyMeter: 10,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      },
      {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 150,
        diaturOlehUid: 'uid-palsu',
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      },
      {
        lat: -8.583069,
        lng: 116.116543,
        radiusMeter: 150,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: Timestamp.fromMillis(Date.now() - 60000),
      },
    ];
    for (const payload of invalidPayloads) {
      await assertFails(
        setDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah'), payload),
      );
    }

    // 6. Hapus (Reset) /pengaturan/lokasiSekolah ditolak bagi non-admin, diizinkan bagi Admin Utama tanpa menghapus /absensi atau /users, dan guru ditolak absen saat lokasi belum diatur
    const todayWita = formatWitaDateKey(new Date());
    const guruPulangUid = 'guru-pulang-loc';
    await seedUser(guruPulangUid, {
      namaLengkap: 'Guru Pulang Loc',
      email: 'pulang.loc@example.com',
      role: 'guru',
      status: 'active',
    });
    const guruPulangDb = testEnv
      .authenticatedContext(guruPulangUid, {
        email: 'pulang.loc@example.com',
        email_verified: true,
      })
      .firestore();

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const rootDb = context.firestore();
      await setDoc(doc(rootDb, 'absensi', `${guruActiveUid}_2026-12-01`), {
        uid: guruActiveUid,
        namaLengkap: 'Guru Active',
        email: 'active.loc@example.com',
        tanggal: '2026-12-01',
        waktuDatang: Timestamp.now(),
      });
      await setDoc(doc(rootDb, 'absensi', `${guruPulangUid}_${todayWita}`), {
        uid: guruPulangUid,
        namaLengkap: 'Guru Pulang Loc',
        email: 'pulang.loc@example.com',
        tanggal: todayWita,
        waktuDatang: Timestamp.now(),
      });
    });

    await assertFails(deleteDoc(doc(guruActiveDb, 'pengaturan', 'lokasiSekolah')));
    await assertSucceeds(deleteDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah')));

    // Setelah reset, lokasiSekolah tidak ada, tetapi /absensi dan /users tetap utuh
    const afterResetLocSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah')),
    );
    assert.equal(afterResetLocSnap.exists(), false);
    const preservedUserSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'users', guruActiveUid)),
    );
    assert.equal(preservedUserSnap.exists(), true);
    const preservedAbsenSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'absensi', `${guruActiveUid}_2026-12-01`)),
    );
    assert.equal(preservedAbsenSnap.exists(), true);

    // Guru ditolak Absen Datang (dokumen hari ini belum ada) dan Absen Pulang (dokumen hari ini sudah ada tanpa pulang) saat lokasiSekolah belum diatur
    await assertFails(
      setDoc(doc(guruActiveDb, 'absensi', `${guruActiveUid}_${todayWita}`), {
        uid: guruActiveUid,
        namaLengkap: 'Guru Active',
        email: 'active.loc@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: { lat: -8.583069, lng: 116.116543, akurasiMeter: 10 },
      }),
    );
    await assertFails(
      updateDoc(doc(guruPulangDb, 'absensi', `${guruPulangUid}_${todayWita}`), {
        waktuPulang: serverTimestamp(),
        lokasiPulang: { lat: -8.583069, lng: 116.116543, akurasiMeter: 10 },
      }),
    );

    // 7. Setelah reset, Admin Utama dapat menetapkan titik baru jauh dari lokasi lama (mis. dari rumah), lalu mereset & menimpa lagi di pintu kantor
    await assertSucceeds(
      setDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah'), {
        lat: -8.631245,
        lng: 116.152891,
        radiusMeter: 15,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );
    await assertSucceeds(deleteDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah')));
    await assertSucceeds(
      setDoc(doc(adminDb, 'pengaturan', 'lokasiSekolah'), {
        lat: -8.583112,
        lng: 116.116598,
        radiusMeter: 15,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );
  });

  test('draf belum terverifikasi (/pengaturan/kandidatLokasiSekolah): hanya Admin Utama yang boleh baca/tulis/hapus; guru tidak dapat membaca maupun memakai untuk absen', async () => {
    const adminUid = 'admin-kandidat-1';
    const guruActiveUid = 'guru-kandidat-active';
    const todayWita = formatWitaDateKey(new Date());

    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });
    await seedUser(guruActiveUid, {
      namaLengkap: 'Guru Kandidat',
      email: 'gurukandidat@example.com',
      role: 'guru',
      status: 'active',
    });

    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();
    const guruActiveDb = testEnv
      .authenticatedContext(guruActiveUid, {
        email: 'gurukandidat@example.com',
        email_verified: true,
      })
      .firestore();

    // Admin menyimpan draf input manual (Belum Terverifikasi) ke kandidatLokasiSekolah
    await assertSucceeds(
      setDoc(doc(adminDb, 'pengaturan', 'kandidatLokasiSekolah'), {
        lat: -8.5835,
        lng: 116.117,
        radiusMeter: 15,
        statusVerifikasi: 'unverified',
        sumber: 'manual',
        akurasiMeter: null,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );

    // Admin dapat membaca & memperbarui draf dengan GPS kurang akurat (45 m)
    const adminCandidateSnap = await assertSucceeds(
      getDoc(doc(adminDb, 'pengaturan', 'kandidatLokasiSekolah')),
    );
    assert.equal(adminCandidateSnap.data()?.statusVerifikasi, 'unverified');

    await assertSucceeds(
      setDoc(doc(adminDb, 'pengaturan', 'kandidatLokasiSekolah'), {
        lat: -8.5835,
        lng: 116.117,
        radiusMeter: 20,
        statusVerifikasi: 'unverified',
        sumber: 'gps_kurang_akurat',
        akurasiMeter: 45,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );

    // Guru aktif DITOLAK membaca atau menulis kandidatLokasiSekolah
    await assertFails(
      getDoc(doc(guruActiveDb, 'pengaturan', 'kandidatLokasiSekolah')),
    );
    await assertFails(
      setDoc(doc(guruActiveDb, 'pengaturan', 'kandidatLokasiSekolah'), {
        lat: -8.5835,
        lng: 116.117,
        radiusMeter: 15,
        statusVerifikasi: 'unverified',
        sumber: 'manual',
        akurasiMeter: null,
        diaturOlehUid: guruActiveUid,
        diaturOlehEmail: 'gurukandidat@example.com',
        diaturPada: serverTimestamp(),
      }),
    );

    // Karena lokasiSekolah (titik terverifikasi) belum ada, guru tetap DITOLAK absen meski berada di titik kandidat
    await assertFails(
      setDoc(doc(guruActiveDb, 'absensi', `${guruActiveUid}_${todayWita}`), {
        uid: guruActiveUid,
        namaLengkap: 'Guru Kandidat',
        email: 'gurukandidat@example.com',
        tanggal: todayWita,
        waktuDatang: serverTimestamp(),
        lokasiDatang: {
          lat: -8.5835,
          lng: 116.117,
          akurasiMeter: 10,
        },
      }),
    );

    // StatusVerifikasi selain 'unverified' pada kandidatLokasiSekolah ditolak
    await assertFails(
      setDoc(doc(adminDb, 'pengaturan', 'kandidatLokasiSekolah'), {
        lat: -8.5835,
        lng: 116.117,
        radiusMeter: 15,
        statusVerifikasi: 'verified',
        sumber: 'manual',
        akurasiMeter: null,
        diaturOlehUid: adminUid,
        diaturOlehEmail: ADMIN_EMAIL,
        diaturPada: serverTimestamp(),
      }),
    );

    // Guru ditolak menghapus kandidat; Admin boleh menghapus kandidat secara eksplisit
    await assertFails(
      deleteDoc(doc(guruActiveDb, 'pengaturan', 'kandidatLokasiSekolah')),
    );
    await assertSucceeds(
      deleteDoc(doc(adminDb, 'pengaturan', 'kandidatLokasiSekolah')),
    );
  });
});
