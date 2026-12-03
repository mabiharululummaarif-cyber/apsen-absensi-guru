/// <reference types="node" />

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  NAMA_LENGKAP_MAX_LENGTH,
  PRIMARY_ADMIN_EMAIL,
  STATUS_REASON_MAX_LENGTH,
  chunkArray,
  getActionLabel,
  getStatusLabel,
  isPrimaryAdminEmail,
  mapUserSnapshotData,
  resolveInitialRoleForUser,
  resolveInitialStatusForUser,
  resolveNextStatusForAdminAction,
  normalizeAccountStatus,
  validateNamaLengkap,
  validateRejectionReason,
} from '../src/services/accountStatusHelpers.ts';
import {
  buildAbsenDocId,
  collectAbsenRuleMismatchHints,
  extractAbsenFirebaseError,
  formatAbsenDiagnosticErrorMessage,
  formatWitaDateKey,
  formatWitaJamMenit,
  formatWitaTanggalLengkap,
} from '../src/services/absensiHelpers.ts';

test('normalizeAccountStatus mendukung status baru, variasi huruf, dan data lama', () => {
  assert.equal(normalizeAccountStatus('pending'), 'pending');
  assert.equal(normalizeAccountStatus('active'), 'active');
  assert.equal(normalizeAccountStatus('rejected'), 'rejected');
  assert.equal(normalizeAccountStatus('blocked'), 'blocked');

  // Kompatibilitas data lama (termasuk variasi kapitalisasi)
  assert.equal(normalizeAccountStatus('menunggu'), 'pending');
  assert.equal(normalizeAccountStatus('Menunggu'), 'pending');
  assert.equal(normalizeAccountStatus('aktif'), 'active');
  assert.equal(normalizeAccountStatus('Aktif'), 'active');
  assert.equal(normalizeAccountStatus('AKTIF'), 'active');
  assert.equal(normalizeAccountStatus('approved'), 'active');
  assert.equal(normalizeAccountStatus('disetujui'), 'active');
  assert.equal(normalizeAccountStatus('ditolak'), 'rejected');
  assert.equal(normalizeAccountStatus('nonaktif'), 'blocked');
  assert.equal(normalizeAccountStatus('Nonaktif'), 'blocked');
  assert.equal(normalizeAccountStatus('disabled'), 'blocked');

  // Fallback boolean hanya ketika field status tidak ada; akun nonaktif/blocked tidak boleh jadi aktif
  assert.equal(normalizeAccountStatus(undefined, { isActive: true }), 'active');
  assert.equal(normalizeAccountStatus(undefined, { aktif: true }), 'active');
  assert.equal(normalizeAccountStatus(undefined, { isActive: false }), 'blocked');
  assert.equal(normalizeAccountStatus(undefined, { blocked: true }), 'blocked');
  assert.equal(normalizeAccountStatus(undefined, { disabled: true }), 'blocked');
  assert.equal(
    normalizeAccountStatus('nonaktif', { isActive: true }),
    'blocked',
  );

  // Fallback aman untuk nilai tak dikenal
  assert.equal(normalizeAccountStatus('unknown'), 'pending');
  assert.equal(normalizeAccountStatus(undefined), 'pending');
});

test('mapUserSnapshotData mempertahankan rawStatus lama, field nama alternatif, dan docId', () => {
  const legacyPending = mapUserSnapshotData('uid-1', {
    uid: 'uid-1',
    namaLengkap: 'Ahmad Fauzi, S.Pd.',
    email: 'ahmad@example.com',
    role: 'guru',
    status: 'menunggu',
  });
  assert.equal(legacyPending.status, 'pending');
  assert.equal(legacyPending.rawStatus, 'menunggu');
  assert.equal(legacyPending.docId, 'uid-1');

  const legacyNameAlt = mapUserSnapshotData('legacy-doc-99', {
    uid: 'uid-99',
    nama: 'Drs. Hasan Basri',
    userEmail: 'hasan@example.com',
    status: 'Aktif',
  });
  assert.equal(legacyNameAlt.docId, 'legacy-doc-99');
  assert.equal(legacyNameAlt.uid, 'uid-99');
  assert.equal(legacyNameAlt.namaLengkap, 'Drs. Hasan Basri');
  assert.equal(legacyNameAlt.email, 'hasan@example.com');
  assert.equal(legacyNameAlt.role, 'guru');
  assert.equal(legacyNameAlt.status, 'active');
  assert.equal(legacyNameAlt.rawStatus, 'Aktif');

  const legacyWithoutName = mapUserSnapshotData(
    'uid-noname',
    {
      email: 'tanpanama@example.com',
      status: 'active',
    },
    'tanpanama@example.com',
  );
  assert.equal(legacyWithoutName.namaLengkap, '');
  assert.equal(legacyWithoutName.status, 'active');

  const legacyBlocked = mapUserSnapshotData('uid-2', {
    uid: 'uid-2',
    namaLengkap: 'Siti Aminah, M.Pd.',
    email: 'siti@example.com',
    role: 'guru',
    status: 'nonaktif',
  });
  assert.equal(legacyBlocked.status, 'blocked');
  assert.equal(legacyBlocked.rawStatus, 'nonaktif');

  const rejectedTeacher = mapUserSnapshotData('uid-3', {
    uid: 'uid-3',
    namaLengkap: 'Budi',
    email: 'budi@example.com',
    role: 'guru',
    status: 'rejected',
    statusReason: 'Harap cantumkan gelar akademik lengkap.',
  });
  assert.equal(rejectedTeacher.status, 'rejected');
  assert.equal(
    rejectedTeacher.statusReason,
    'Harap cantumkan gelar akademik lengkap.',
  );
});

test('isPrimaryAdminEmail dan resolusi role/status awal aman', () => {
  assert.equal(isPrimaryAdminEmail(PRIMARY_ADMIN_EMAIL, true), true);
  assert.equal(
    isPrimaryAdminEmail('  MABIHARULULUMMAARIF321@GMAIL.COM ', true),
    true,
  );
  // Token belum terverifikasi wajib ditolak
  assert.equal(isPrimaryAdminEmail(PRIMARY_ADMIN_EMAIL, false), false);
  assert.equal(isPrimaryAdminEmail('guru@example.com', true), false);

  assert.equal(resolveInitialRoleForUser(PRIMARY_ADMIN_EMAIL, true), 'admin');
  assert.equal(
    resolveInitialStatusForUser(PRIMARY_ADMIN_EMAIL, true),
    'active',
  );

  assert.equal(resolveInitialRoleForUser('guru@example.com', true), 'guru');
  assert.equal(
    resolveInitialStatusForUser('guru@example.com', true),
    'pending',
  );
});

test('validasi nama lengkap beserta gelar dan alasan penolakan sesuai blueprint', () => {
  assert.ok(validateNamaLengkap('') !== '');
  assert.ok(validateNamaLengkap('Ab') !== '');
  assert.equal(validateNamaLengkap('Ahmad Fauzi, S.Pd.'), '');
  assert.ok(
    validateNamaLengkap('A'.repeat(NAMA_LENGKAP_MAX_LENGTH + 1)) !== '',
  );

  assert.ok(validateRejectionReason('') !== '');
  assert.ok(validateRejectionReason('No') !== '');
  assert.equal(
    validateRejectionReason('Gelar akademik belum tercantum.'),
    '',
  );
  assert.ok(
    validateRejectionReason('X'.repeat(STATUS_REASON_MAX_LENGTH + 1)) !== '',
  );
});

test('transisi status dan label bahasa Indonesia akurat', () => {
  assert.equal(resolveNextStatusForAdminAction('approve'), 'active');
  assert.equal(resolveNextStatusForAdminAction('reactivate'), 'active');
  assert.equal(resolveNextStatusForAdminAction('reject'), 'rejected');
  assert.equal(resolveNextStatusForAdminAction('block'), 'blocked');

  assert.equal(getStatusLabel('pending'), 'Menunggu Persetujuan');
  assert.equal(getStatusLabel('menunggu'), 'Menunggu Persetujuan');
  assert.equal(getStatusLabel('active'), 'Aktif');
  assert.equal(getStatusLabel('aktif'), 'Aktif');
  assert.equal(getStatusLabel('rejected'), 'Ditolak');
  assert.equal(getStatusLabel('blocked'), 'Diblokir');
  assert.equal(getStatusLabel('nonaktif'), 'Diblokir');

  assert.equal(getActionLabel('register'), 'Pendaftaran Baru');
  assert.equal(getActionLabel('resubmit'), 'Pengajuan Ulang');
  assert.equal(getActionLabel('approve'), 'Disetujui');
  assert.equal(getActionLabel('reject'), 'Ditolak');
  assert.equal(getActionLabel('block'), 'Diblokir');
  assert.equal(getActionLabel('reactivate'), 'Diaktifkan Kembali');
});

test('firestore.rules menegakkan seluruh invarian keamanan dan blueprint sinkron', () => {
  const rulesText = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8',
  );
  const blueprint = JSON.parse(
    fs.readFileSync(
      path.resolve(process.cwd(), 'firebase-blueprint.json'),
      'utf8',
    ),
  );

  // Blueprint memiliki semua koleksi yang diperlukan
  assert.ok(blueprint.firestore['/users/{userId}']);
  assert.ok(blueprint.firestore['/statusHistory/{historyId}']);
  assert.ok(blueprint.firestore['/absensi/{absenId}']);
  assert.ok(blueprint.firestore['/admins/{adminId}']);

  // Catch-all default deny
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);

  // Admin utama wajib email_verified == true
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /mabiharululummaarif321@gmail\.com/);

  // Isolasi PII: list hanya untuk admin utama atau query dokumen milik sendiri yang terverifikasi
  assert.match(
    rulesText,
    /allow list:\s*if isPrimaryAdmin\(\)\s*\|\|\s*\(\s*isVerifiedUser\(\)[\s\S]*resource\.data\.uid == request\.auth\.uid[\s\S]*resource\.data\.email == request\.auth\.token\.email/,
  );

  // Guru hanya boleh update ketika existing().status == 'rejected' -> 'pending' (anti-bypass blocked)
  assert.match(rulesText, /existing\(\)\.status\.lower\(\) == 'rejected'/);
  assert.match(rulesText, /incoming\(\)\.status == 'pending'/);

  // Penolakan oleh admin wajib alasan >= 3 karakter
  assert.match(
    rulesText,
    /incoming\(\)\.status != 'rejected' \|\| incoming\(\)\.statusReason\.size\(\) >= 3/,
  );

  // Atomicity getAfter pada kedua koleksi + statusHistory tidak bisa di-update + izin delete khusus admin untuk akun guru
  assert.match(rulesText, /hasMatchingAuditLog\(/);
  assert.match(rulesText, /getAfter\(/);
  assert.match(
    rulesText,
    /allow delete:\s*if isPrimaryAdmin\(\)[\s\S]*!isOwner\(userId\)[\s\S]*resource\.data\.role == 'guru'/,
  );
  assert.match(rulesText, /match \/statusHistory\/\{historyId\}/);
  assert.match(rulesText, /allow update:\s*if false;/);
  assert.match(
    rulesText,
    /allow delete:\s*if isPrimaryAdmin\(\)[\s\S]*resource\.data\.targetUid != request\.auth\.uid/,
  );
  assert.match(rulesText, /match \/absensi\/\{absenId\}/);
  assert.match(
    rulesText,
    /allow get:\s*if isVerifiedUser\(\)[\s\S]*exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(request\.auth\.uid\)\)[\s\S]*data\.role == 'guru'[\s\S]*data\.status == 'active'[\s\S]*resource\.data\.uid == request\.auth\.uid/,
  );
  assert.match(
    rulesText,
    /allow list:\s*if isVerifiedUser\(\)[\s\S]*exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(request\.auth\.uid\)\)[\s\S]*data\.role == 'guru'[\s\S]*data\.status == 'active'[\s\S]*resource\.data\.uid == request\.auth\.uid/,
  );
  assert.doesNotMatch(
    rulesText,
    /match \/absensi\/\{absenId\}[\s\S]*isPrimaryAdmin\(/,
  );
  assert.match(
    rulesText,
    /formatWitaDate\(request\.time \+ duration\.value\(8, 'h'\)\)/,
  );
  assert.match(rulesText, /incoming\(\)\.waktuDatang == request\.time/);
  assert.match(rulesText, /data\.role == 'guru'/);
  assert.match(rulesText, /data\.status == 'active'/);
  assert.match(rulesText, /match \/absensi\/\{absenId\}[\s\S]*allow update, delete:\s*if false;/);
  assert.match(rulesText, /match \/admins\/\{adminId\}\s*\{\s*allow read, write: if false;/);
});

test('matriks baca /absensi: hanya guru active membaca miliknya; pending, rejected, blocked, dan admin ditolak', () => {
  const rulesText = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8',
  );
  const absensiMatch = rulesText.match(
    /match \/absensi\/\{absenId\}[\s\S]*?(?=\n\s*\/\/ Koleksi \/admins)/,
  );
  assert.ok(absensiMatch, 'Blok /absensi/{absenId} harus ditemukan');
  const absensiBlock = absensiMatch[0];

  // Pastikan allow get dan allow list keduanya mewajibkan role == 'guru' dan status == 'active'
  const getSection = absensiBlock.match(/allow get:[\s\S]*?allow list:/)?.[0] ?? '';
  const listSection = absensiBlock.match(/allow list:[\s\S]*?allow create:/)?.[0] ?? '';
  for (const section of [getSection, listSection]) {
    assert.match(section, /isVerifiedUser\(\)/);
    assert.match(section, /data\.role == 'guru'/);
    assert.match(section, /data\.status == 'active'/);
    assert.match(section, /resource\.data\.uid == request\.auth\.uid/);
    assert.doesNotMatch(section, /isPrimaryAdmin\(/);
  }

  // Simulasi matriks evaluasi sesuai kondisi aturan allow get & allow list di atas
  const evaluateCanReadOwnAbsensi = (params: {
    emailVerified: boolean;
    authUid: string;
    targetDocUid: string;
    userDoc: { role: string; status: string } | null;
    docExists: boolean;
    absenId: string;
  }): boolean => {
    if (!params.emailVerified) return false;
    if (!params.userDoc) return false;
    if (params.userDoc.role !== 'guru' || params.userDoc.status !== 'active') {
      return false;
    }
    if (params.docExists) {
      return params.targetDocUid === params.authUid;
    }
    return (
      params.absenId.length === params.authUid.length + 11 &&
      params.absenId.startsWith(`${params.authUid}_`)
    );
  };

  assert.equal(
    evaluateCanReadOwnAbsensi({
      emailVerified: true,
      authUid: 'guru-1',
      targetDocUid: 'guru-1',
      userDoc: { role: 'guru', status: 'active' },
      docExists: true,
      absenId: 'guru-1_2026-12-03',
    }),
    true,
  );
  assert.equal(
    evaluateCanReadOwnAbsensi({
      emailVerified: true,
      authUid: 'guru-1',
      targetDocUid: 'guru-1',
      userDoc: { role: 'guru', status: 'active' },
      docExists: false,
      absenId: 'guru-1_2026-12-03',
    }),
    true,
  );

  for (const deniedStatus of ['pending', 'rejected', 'blocked', 'aktif', 'menunggu', 'nonaktif']) {
    assert.equal(
      evaluateCanReadOwnAbsensi({
        emailVerified: true,
        authUid: 'guru-1',
        targetDocUid: 'guru-1',
        userDoc: { role: 'guru', status: deniedStatus },
        docExists: true,
        absenId: 'guru-1_2026-12-03',
      }),
      false,
    );
  }

  assert.equal(
    evaluateCanReadOwnAbsensi({
      emailVerified: true,
      authUid: 'admin-1',
      targetDocUid: 'guru-1',
      userDoc: { role: 'admin', status: 'active' },
      docExists: true,
      absenId: 'guru-1_2026-12-03',
    }),
    false,
  );
  assert.equal(
    evaluateCanReadOwnAbsensi({
      emailVerified: true,
      authUid: 'guru-1',
      targetDocUid: 'guru-2',
      userDoc: { role: 'guru', status: 'active' },
      docExists: true,
      absenId: 'guru-2_2026-12-03',
    }),
    false,
  );
});

test('chunkArray memecah operasi hapus per 500 sesuai batas batch Firestore', () => {
  const small = Array.from({ length: 12 }, (_, idx) => idx);
  assert.equal(chunkArray(small, 500).length, 1);

  const large = Array.from({ length: 1001 }, (_, idx) => idx);
  const chunks = chunkArray(large, 500);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 500);
  assert.equal(chunks[1].length, 500);
  assert.equal(chunks[2].length, 1);
});

test('absensiHelpers menghitung tanggal YYYY-MM-DD dan jam HH.MM zona WITA dengan tepat', () => {
  // 2026-12-03 15:59:00 UTC == 2026-12-03 23:59:00 WITA
  const beforeWitaMidnight = new Date('2026-12-03T15:59:00.000Z');
  assert.equal(formatWitaDateKey(beforeWitaMidnight), '2026-12-03');
  assert.equal(formatWitaJamMenit(beforeWitaMidnight), '23.59 WITA');

  // 2026-12-03 16:05:00 UTC == 2026-12-04 00:05:00 WITA
  const afterWitaMidnight = new Date('2026-12-03T16:05:00.000Z');
  assert.equal(formatWitaDateKey(afterWitaMidnight), '2026-12-04');
  assert.equal(formatWitaJamMenit(afterWitaMidnight), '00.05 WITA');

  // Format doc ID dan tanggal Indonesia
  assert.equal(buildAbsenDocId('guru123', '2026-12-03'), 'guru123_2026-12-03');
  const label = formatWitaTanggalLengkap(new Date('2026-12-03T01:00:00.000Z'));
  assert.match(label, /Kamis, 3 Desember 2026/);
});

test('absensiHelpers menangkap kode error Firebase asli dan mendeteksi ketidaksesuaian profil vs rules', () => {
  const firebaseErr = Object.assign(
    new Error('Missing or insufficient permissions.'),
    { code: 'permission-denied' },
  );
  const extracted = extractAbsenFirebaseError(firebaseErr);
  assert.equal(extracted.code, 'permission-denied');
  assert.equal(extracted.rawMessage, 'Missing or insufficient permissions.');

  const hints = collectAbsenRuleMismatchHints({
    authUid: 'auth-uid-1',
    emailVerified: true,
    profileDocId: 'legacy-doc-99',
    profileUid: 'legacy-uid-99',
    profileRole: 'guru',
    profileStatus: 'active',
    profileRawStatus: 'Aktif',
  });
  assert.equal(hints.length, 3);
  assert.match(hints[0], /ID dokumen profil/);
  assert.match(hints[1], /Field uid profil/);
  assert.match(hints[2], /Status asli dokumen/);

  const formatted = formatAbsenDiagnosticErrorMessage(
    'Absen Datang',
    firebaseErr,
    {
      authUid: 'auth-uid-1',
      emailVerified: true,
      profileDocId: 'auth-uid-1',
      profileUid: 'auth-uid-1',
      profileRole: 'guru',
      profileStatus: 'active',
      profileRawStatus: 'active',
    },
  );
  assert.match(formatted, /Kode: permission-denied/);
  assert.match(formatted, /Pesan asli: Missing or insufficient permissions\./);
});

