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

let testEnv: RulesTestEnvironment;

function parseEmulatorHost(): { host: string; port: number } {
  const raw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = raw.split(':');
  return {
    host: host || '127.0.0.1',
    port: Number(portStr) || 8080,
  };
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
        }),
      );
    }
  });

  test('admin utama dapat membaca dan merekap absensi guru, tetapi tetap ditolak menulis/mengubah/menghapus absensi', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const adminUid = 'admin-utama-1';
    const guruUid = 'guru-target-1';
    const guruAbsenId = `${guruUid}_${todayWita}`;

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
      }),
    );
    await assertFails(
      updateDoc(doc(adminDb, 'absensi', guruAbsenId), {
        waktuPulang: serverTimestamp(),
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

  test('guru active dapat membuat absen dengan serverTimestamp & tanggal WITA yang benar, dan ditolak bila memalsukan data', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const yesterdayWita = formatWitaDateKey(Date.now() - 24 * 60 * 60 * 1000);
    const uid = 'guru-create-1';
    const absenId = `${uid}_${todayWita}`;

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
      }),
    );
  });

  test('guru tidak dapat membuat absen dua kali pada tanggal yang sama, tidak dapat mengubah field datang, dan tidak dapat menghapus absensi', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const uid = 'guru-once-1';
    const absenId = `${uid}_${todayWita}`;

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
      }),
    );

    // Mengubah field selain waktuPulang dan menghapus dokumen ditolak
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        namaLengkap: 'Nama Diubah',
      }),
    );
    await assertFails(deleteDoc(doc(db, 'absensi', absenId)));
  });

  test('Absen Pulang: guru active dapat mengisi waktuPulang sekali di hari WITA yang sama, dan ditolak bila melanggar syarat', async () => {
    const todayWita = formatWitaDateKey(new Date());
    const yesterdayWita = formatWitaDateKey(Date.now() - 24 * 60 * 60 * 1000);
    const uid = 'guru-pulang-1';
    const absenId = `${uid}_${todayWita}`;
    const yesterdayAbsenId = `${uid}_${yesterdayWita}`;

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

    // 1. Guru lain ditolak update waktuPulang milik Dewi
    const otherDb = testEnv
      .authenticatedContext('guru-pulang-lain', {
        email: 'gurulain@example.com',
        email_verified: true,
      })
      .firestore();
    await assertFails(
      updateDoc(doc(otherDb, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
      }),
    );

    // 2. Akun pending & admin ditolak update waktuPulang
    const pendingDb = testEnv
      .authenticatedContext('guru-pulang-pending', {
        email: 'pendingpulang@example.com',
        email_verified: true,
      })
      .firestore();
    await assertFails(
      updateDoc(doc(pendingDb, 'absensi', `guru-pulang-pending_${todayWita}`), {
        waktuPulang: serverTimestamp(),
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
      }),
    );

    // 3. Jam HP palsu, field tambahan, dan ubah field lain bersama waktuPulang ditolak
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: Timestamp.fromMillis(Date.now() - 5000),
      }),
    );
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
        catatan: 'Pulang cepat',
      }),
    );
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
        namaLengkap: 'Nama Diubah',
      }),
    );

    // 4. Mengisi waktuPulang pada dokumen hari kemarin (lewat tengah malam WITA) ditolak
    await assertFails(
      updateDoc(doc(db, 'absensi', yesterdayAbsenId), {
        waktuPulang: serverTimestamp(),
      }),
    );

    // 5. Absen pulang sah pada hari WITA yang sama diterima
    await assertSucceeds(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
      }),
    );

    // 6. Mengubah / mengisi ulang waktuPulang untuk kedua kalinya ditolak
    await assertFails(
      updateDoc(doc(db, 'absensi', absenId), {
        waktuPulang: serverTimestamp(),
      }),
    );
  });
});

describe('Firestore Security Rules Runtime: /users/{userId} - Koreksi Nama Guru Pending', () => {
  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  test('pending dapat mengubah nama sendiri (termasuk status lama menunggu), tetap tersimpan setelah login ulang, dan tetap dapat disetujui admin', async () => {
    const uid = 'guru-pending-edit-1';
    const legacyUid = 'guru-menunggu-edit-1';
    const adminUid = 'admin-utama-approve';

    await seedUser(uid, {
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
    await seedUser(adminUid, {
      namaLengkap: 'Admin Utama',
      email: ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    });

    const pendingDb = testEnv
      .authenticatedContext(uid, {
        email: 'ahmadpending@example.com',
        email_verified: true,
      })
      .firestore();

    await assertSucceeds(
      updateDoc(doc(pendingDb, 'users', uid), {
        namaLengkap: 'Ahmad Fauzi, S.Pd.',
        updatedAt: serverTimestamp(),
      }),
    );

    // Status lama 'menunggu' juga tetap kompatibel
    const legacyDb = testEnv
      .authenticatedContext(legacyUid, {
        email: 'hasanmenunggu@example.com',
        email_verified: true,
      })
      .firestore();

    await assertSucceeds(
      updateDoc(doc(legacyDb, 'users', legacyUid), {
        namaLengkap: 'Drs. Hasan Basri',
        updatedAt: serverTimestamp(),
      }),
    );

    // Simulasi logout lalu login kembali dengan context autentikasi baru
    const reloginDb = testEnv
      .authenticatedContext(uid, {
        email: 'ahmadpending@example.com',
        email_verified: true,
      })
      .firestore();
    const afterReloginSnap = await assertSucceeds(getDoc(doc(reloginDb, 'users', uid)));
    assert.equal(afterReloginSnap.data()?.namaLengkap, 'Ahmad Fauzi, S.Pd.');
    assert.equal(afterReloginSnap.data()?.status, 'pending');
    assert.equal(afterReloginSnap.data()?.role, 'guru');

    // Admin tetap dapat menyetujui akun memakai nama terbaru
    const adminDb = testEnv
      .authenticatedContext(adminUid, {
        email: ADMIN_EMAIL,
        email_verified: true,
      })
      .firestore();
    const historyRef = doc(collection(adminDb, 'statusHistory'));
    const batch = writeBatch(adminDb);
    batch.update(doc(adminDb, 'users', uid), {
      status: 'active',
      statusReason: '',
      reviewedByUid: adminUid,
      reviewedByEmail: ADMIN_EMAIL,
      lastHistoryId: historyRef.id,
      statusUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(historyRef, {
      targetUid: uid,
      targetName: 'Ahmad Fauzi, S.Pd.',
      targetEmail: 'ahmadpending@example.com',
      previousStatus: 'pending',
      newStatus: 'active',
      actionType: 'approve',
      reason: 'Pendaftaran disetujui oleh admin utama',
      changedByUid: adminUid,
      changedByEmail: ADMIN_EMAIL,
      changedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());

    // Setelah disetujui (active), guru tidak bisa lagi mengedit namanya sendiri
    await assertFails(
      updateDoc(doc(reloginDb, 'users', uid), {
        namaLengkap: 'Nama Diubah Lagi',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  test('pending ditolak mengubah akun orang lain, mengubah role/status/field lain, dan status active/rejected/blocked ditolak memakai jalur edit ini', async () => {
    await seedUser('guru-pending-a', {
      namaLengkap: 'Guru Pending A',
      email: 'pendinga@example.com',
      role: 'guru',
      status: 'pending',
    });
    await seedUser('guru-pending-b', {
      namaLengkap: 'Guru Pending B',
      email: 'pendingb@example.com',
      role: 'guru',
      status: 'pending',
    });
    await seedUser('guru-active', {
      namaLengkap: 'Guru Active',
      email: 'active@example.com',
      role: 'guru',
      status: 'active',
    });
    await seedUser('guru-rejected', {
      namaLengkap: 'Guru Rejected',
      email: 'rejected@example.com',
      role: 'guru',
      status: 'rejected',
    });
    await seedUser('guru-blocked', {
      namaLengkap: 'Guru Blocked',
      email: 'blocked@example.com',
      role: 'guru',
      status: 'blocked',
    });

    const pendingADb = testEnv
      .authenticatedContext('guru-pending-a', {
        email: 'pendinga@example.com',
        email_verified: true,
      })
      .firestore();

    // Tidak boleh ubah nama akun lain
    await assertFails(
      updateDoc(doc(pendingADb, 'users', 'guru-pending-b'), {
        namaLengkap: 'Diubah Orang Lain',
        updatedAt: serverTimestamp(),
      }),
    );

    // Tidak boleh ubah role, status, email, uid, atau menambah field lain
    await assertFails(
      updateDoc(doc(pendingADb, 'users', 'guru-pending-a'), {
        namaLengkap: 'Guru Pending A',
        role: 'admin',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(pendingADb, 'users', 'guru-pending-a'), {
        namaLengkap: 'Guru Pending A',
        status: 'active',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(pendingADb, 'users', 'guru-pending-a'), {
        namaLengkap: 'Guru Pending A',
        email: 'spoof@example.com',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(pendingADb, 'users', 'guru-pending-a'), {
        namaLengkap: 'Guru Pending A',
        statusReason: 'Dipalsukan',
        updatedAt: serverTimestamp(),
      }),
    );

    // Active, rejected, dan blocked tidak boleh memakai fitur edit nama langsung
    for (const item of [
      { uid: 'guru-active', email: 'active@example.com' },
      { uid: 'guru-rejected', email: 'rejected@example.com' },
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
