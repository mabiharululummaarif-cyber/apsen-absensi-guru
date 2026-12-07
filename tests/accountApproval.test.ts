/// <reference types="node" />

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  NAMA_LENGKAP_MAX_LENGTH,
  PRIMARY_ADMIN_EMAIL,
  STATUS_REASON_MAX_LENGTH,
  canDeleteTeacherAccount,
  chunkArray,
  getActionLabel,
  getStatusLabel,
  getVisibleAdminCardActions,
  isPrimaryAdminEmail,
  mapUserSnapshotData,
  resolveInitialRoleForUser,
  resolveInitialStatusForUser,
  resolveNextStatusForAdminAction,
  normalizeAccountStatus,
  validateDeletionReason,
  validateNamaLengkap,
  validateRejectionReason,
} from '../src/services/accountStatusHelpers.ts';
import {
  ABSENSI_LOG_REASON_MAX_LENGTH,
  ABSENSI_LOG_REASON_MIN_LENGTH,
  buildAbsenDocId,
  buildAbsenDocSignature,
  buildAbsensiLogId,
  formatWitaDateKey,
  formatWitaJamMenit,
  formatWitaTanggalLengkap,
  getAbsensiCorrectionLabel,
  mapAbsenSnapshotData,
  mapAbsensiLogSnapshotData,
  validateAbsensiCorrectionReason,
} from '../src/services/absensiHelpers.ts';
import {
  buildDailyAbsensiRecap,
  clampWitaDateKey,
  formatWitaDateKeyToLongLabel,
  getYesterdayWitaDateKey,
} from '../src/services/absensiRecapHelpers.ts';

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
  assert.ok(blueprint.firestore['/absensiLog/{logId}']);
  assert.ok(blueprint.firestore['/admins/{adminId}']);
  assert.ok(blueprint.entities.AbsensiDatang.properties.waktuPulang);
  assert.ok(blueprint.entities.AbsensiLogEntry);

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

  // Guru hanya boleh update penuh ketika existing().status == 'rejected' -> 'pending' (anti-bypass blocked)
  assert.match(rulesText, /existing\(\)\.status\.lower\(\) == 'rejected'/);
  assert.match(rulesText, /incoming\(\)\.status == 'pending'/);
  assert.match(
    rulesText,
    /hasMatchingAuditLog\([\s\S]*incoming\(\)\.lastHistoryId,[\s\S]*userId,[\s\S]*existing\(\)\.status,[\s\S]*'pending',[\s\S]*'resubmit'[\s\S]*\)/,
  );

  // Guru berstatus pending (maupun status lama 'menunggu') ditolak mengubah namaLengkap langsung di Firestore
  assert.doesNotMatch(
    rulesText,
    /existing\(\)\.status\.lower\(\) in \['pending', 'menunggu'\]/,
  );
  assert.doesNotMatch(
    rulesText,
    /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\[\s*'namaLengkap',\s*'updatedAt'\s*\]\)/,
  );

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
    /match \/absensi\/\{absenId\}[\s\S]*allow get, list:\s*if isPrimaryAdmin\(\);/,
  );
  assert.match(
    rulesText,
    /allow get:\s*if isVerifiedUser\(\)[\s\S]*isValidId\(absenId\)[\s\S]*absenId\.size\(\) == request\.auth\.uid\.size\(\) \+ 11[\s\S]*absenId\[0:request\.auth\.uid\.size\(\) \+ 1\] == request\.auth\.uid \+ '_'[\s\S]*matches\('\^\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}\$'\)/,
  );
  assert.match(
    rulesText,
    /allow list:\s*if isVerifiedUser\(\)\s*&& resource\.data\.uid == request\.auth\.uid;/,
  );
  assert.match(
    rulesText,
    /formatWitaDate\(request\.time \+ duration\.value\(8, 'h'\)\)/,
  );
  assert.match(rulesText, /incoming\(\)\.waktuDatang == request\.time/);
  assert.match(rulesText, /data\.role == 'guru'/);
  assert.match(rulesText, /data\.status == 'active'/);
  assert.match(
    rulesText,
    /match \/absensi\/\{absenId\}[\s\S]*allow update:[\s\S]*!?\('waktuPulang' in existing\(\)\)[\s\S]*affectedKeys\(\)\.hasOnly\(\['waktuPulang'\]\)[\s\S]*incoming\(\)\.waktuPulang == request\.time/,
  );
  assert.match(rulesText, /match \/absensiLog\/\{logId\}/);
  assert.match(
    rulesText,
    /match \/absensiLog\/\{logId\}[\s\S]*allow get, list:\s*if isPrimaryAdmin\(\);[\s\S]*allow update, delete:\s*if false;/,
  );
  assert.match(rulesText, /match \/admins\/\{adminId\}\s*\{\s*allow read, write: if false;/);
});

test('matriks baca & koreksi /absensi serta /absensiLog: aturan guru tetap utuh, admin hanya koreksi atomik dengan /absensiLog', () => {
  const rulesText = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8',
  );
  const absensiMatch = rulesText.match(
    /match \/absensi\/\{absenId\}[\s\S]*?(?=\n\s*match \/absensiLog\/\{logId\})/,
  );
  assert.ok(absensiMatch, 'Blok /absensi/{absenId} harus ditemukan');
  const absensiBlock = absensiMatch[0];

  const absensiLogMatch = rulesText.match(
    /match \/absensiLog\/\{logId\}[\s\S]*?(?=\n\s*\/\/ Koleksi \/admins)/,
  );
  assert.ok(absensiLogMatch, 'Blok /absensiLog/{logId} harus ditemukan');
  const absensiLogBlock = absensiLogMatch[0];

  const adminReadSection = absensiBlock.match(/allow get, list:[\s\S]*?(?=\n\s*\/\/ Pengguna terverifikasi)/)?.[0] ?? '';
  const getSection = absensiBlock.match(/allow get:\s*if isVerifiedUser\(\)[\s\S]*?allow list:/)?.[0] ?? '';
  const listSection = absensiBlock.match(/allow list:\s*if isVerifiedUser\(\)[\s\S]*?allow create:/)?.[0] ?? '';
  const createSection = absensiBlock.match(/allow create:[\s\S]*?allow update:/)?.[0] ?? '';
  const guruUpdateSection = absensiBlock.match(/allow update:\s*if isVerifiedUser\(\)[\s\S]*?(?=\n\s*\/\/ Guru tetap ditolak)/)?.[0] ?? '';
  const adminUpdateSection = absensiBlock.match(/allow update:\s*if isPrimaryAdmin\(\)[\s\S]*?(?=\n\s*\/\/ Guru ditolak menghapus)/)?.[0] ?? '';
  const deleteSection = absensiBlock.match(/allow delete:[\s\S]*$/)?.[0] ?? '';

  // Admin utama tetap ditolak membuat dokumen absen atau mengisi jam datang/pulang
  assert.match(adminReadSection, /allow get, list:\s*if isPrimaryAdmin\(\);/);
  assert.doesNotMatch(createSection, /isPrimaryAdmin\(/);
  assert.doesNotMatch(guruUpdateSection, /isPrimaryAdmin\(/);

  // allow get guru tidak boleh memakai resource.data agar dokumen belum ada tidak error
  assert.match(getSection, /isVerifiedUser\(\)/);
  assert.match(getSection, /isValidId\(absenId\)/);
  assert.doesNotMatch(getSection, /resource/);
  assert.match(getSection, /\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}/);

  // allow list guru hanya memeriksa kepemilikan resource.data.uid
  assert.match(listSection, /isVerifiedUser\(\)/);
  assert.match(listSection, /resource\.data\.uid == request\.auth\.uid/);
  assert.doesNotMatch(listSection, /get\(/);
  assert.doesNotMatch(listSection, /exists\(/);

  // allow create tetap mewajibkan guru active
  assert.match(createSection, /data\.role == 'guru'/);
  assert.match(createSection, /data\.status == 'active'/);

  // allow update guru tetap mewajibkan syarat ketat Absen Pulang
  assert.match(guruUpdateSection, /isVerifiedUser\(\)/);
  assert.match(guruUpdateSection, /isValidId\(absenId\)/);
  assert.match(guruUpdateSection, /existing\(\)\.uid == request\.auth\.uid/);
  assert.match(guruUpdateSection, /data\.role == 'guru'/);
  assert.match(guruUpdateSection, /data\.status == 'active'/);
  assert.match(guruUpdateSection, /!\('waktuPulang' in existing\(\)\)/);
  assert.match(guruUpdateSection, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['waktuPulang'\]\)/);
  assert.match(guruUpdateSection, /incoming\(\)\.waktuPulang == request\.time/);
  assert.match(guruUpdateSection, /existing\(\)\.tanggal == formatWitaDate\(request\.time \+ duration\.value\(8, 'h'\)\)/);
  assert.match(guruUpdateSection, /request\.time >= existing\(\)\.waktuDatang/);

  // allow update admin hanya boleh menghapus field waktuPulang dan wajib atomik dengan /absensiLog (_p_)
  assert.match(adminUpdateSection, /isPrimaryAdmin\(\)/);
  assert.match(adminUpdateSection, /isValidAbsensi\(incoming\(\)\)/);
  assert.match(adminUpdateSection, /!\('waktuPulang' in incoming\(\)\)/);
  assert.match(adminUpdateSection, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['waktuPulang'\]\)/);
  assert.match(adminUpdateSection, /absenId \+ '_p_' \+ string\(existing\(\)\.waktuPulang\.toMillis\(\)\)/);
  assert.match(adminUpdateSection, /\.data\.jenis == 'hapus_jam_pulang'/);

  // allow delete pada /absensi hanya untuk admin utama dan wajib atomik dengan /absensiLog (_d_)
  assert.match(deleteSection, /isPrimaryAdmin\(\)/);
  assert.match(deleteSection, /absenId \+ '_d_' \+ string\(existing\(\)\.waktuDatang\.toMillis\(\)\)/);
  assert.match(deleteSection, /\.data\.jenis == 'hapus_absen'/);

  // /absensiLog/{logId} hanya baca/buat oleh admin utama dan append-only (update/delete false)
  assert.match(absensiLogBlock, /allow get, list:\s*if isPrimaryAdmin\(\);/);
  assert.match(absensiLogBlock, /isValidAbsensiLog\(incoming\(\)\)/);
  assert.match(absensiLogBlock, /incoming\(\)\.dikoreksiOlehUid == request\.auth\.uid/);
  assert.match(absensiLogBlock, /incoming\(\)\.dikoreksiPada == request\.time/);
  assert.match(absensiLogBlock, /!existsAfter\(\/databases\/\$\(database\)\/documents\/absensi\/\$\(incoming\(\)\.absenId\)\)/);
  assert.match(absensiLogBlock, /absensiUnchangedExceptPulang\(/);
  assert.match(absensiLogBlock, /allow update, delete:\s*if false;/);

  // Simulasi matriks evaluasi allow get (tanpa bergantung pada ada/tidaknya dokumen)
  const evaluateCanGetAbsensi = (params: {
    emailVerified: boolean;
    authUid: string;
    absenId: string;
  }): boolean => {
    if (!params.emailVerified) return false;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(params.absenId)) return false;
    if (params.absenId.length !== params.authUid.length + 11) return false;
    if (!params.absenId.startsWith(`${params.authUid}_`)) return false;
    const suffix = params.absenId.slice(params.authUid.length + 1);
    return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(suffix);
  };

  assert.equal(
    evaluateCanGetAbsensi({
      emailVerified: true,
      authUid: 'guru-1',
      absenId: 'guru-1_2026-12-04',
    }),
    true,
  );
  assert.equal(
    evaluateCanGetAbsensi({
      emailVerified: false,
      authUid: 'guru-1',
      absenId: 'guru-1_2026-12-04',
    }),
    false,
  );
  assert.equal(
    evaluateCanGetAbsensi({
      emailVerified: true,
      authUid: 'guru-1',
      absenId: 'guru-2_2026-12-04',
    }),
    false,
  );
  assert.equal(
    evaluateCanGetAbsensi({
      emailVerified: true,
      authUid: 'guru-1',
      absenId: 'guru-1_bukan-tgl',
    }),
    false,
  );
  assert.equal(
    evaluateCanGetAbsensi({
      emailVerified: true,
      authUid: 'guru-1',
      absenId: 'guru-1_2026-12-4',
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

test('absensiHelpers menghitung tanggal YYYY-MM-DD, jam HH.MM WITA, dan memetakan waktuPulang dengan tepat', () => {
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

  // Mapping snapshot dengan dan tanpa waktuPulang
  const datangOnly = mapAbsenSnapshotData('guru123_2026-12-03', {
    uid: 'guru123',
    namaLengkap: 'Ahmad Fauzi, S.Pd.',
    email: 'ahmad@example.com',
    tanggal: '2026-12-03',
    waktuDatang: beforeWitaMidnight,
  });
  assert.equal(datangOnly.waktuPulang, undefined);

  const datangDanPulang = mapAbsenSnapshotData('guru123_2026-12-03', {
    uid: 'guru123',
    namaLengkap: 'Ahmad Fauzi, S.Pd.',
    email: 'ahmad@example.com',
    tanggal: '2026-12-03',
    waktuDatang: beforeWitaMidnight,
    waktuPulang: afterWitaMidnight,
  });
  assert.equal(formatWitaJamMenit(datangDanPulang.waktuPulang), '00.05 WITA');
});

test('absensiRecapHelpers mengelola tanggal WITA, mencegah tanggal masa depan, dan menyusun rekap harian secara tepat', () => {
  // Kemarin WITA lintas bulan & tahun
  assert.equal(getYesterdayWitaDateKey('2026-03-01'), '2026-02-28');
  assert.equal(getYesterdayWitaDateKey('2026-01-01'), '2025-12-31');

  // Tolak/clamp tanggal masa depan atau tidak valid
  assert.equal(clampWitaDateKey('2026-12-10', '2026-12-04'), '2026-12-04');
  assert.equal(clampWitaDateKey('2026-12-03', '2026-12-04'), '2026-12-03');
  assert.equal(clampWitaDateKey('2026-02-30', '2026-12-04'), '2026-12-04');
  assert.match(
    formatWitaDateKeyToLongLabel('2026-12-04'),
    /Jumat, 4 Desember 2026/,
  );

  const teachers = [
    mapUserSnapshotData('admin-1', {
      uid: 'admin-1',
      namaLengkap: 'Admin Utama',
      email: PRIMARY_ADMIN_EMAIL,
      role: 'admin',
      status: 'active',
    }),
    mapUserSnapshotData('guru-budi', {
      uid: 'guru-budi',
      namaLengkap: 'Budi Santoso, S.Pd.',
      email: 'budi@example.com',
      role: 'guru',
      status: 'active',
    }),
    mapUserSnapshotData('guru-citra', {
      uid: 'guru-citra',
      namaLengkap: 'Citra Dewi, S.Pd.',
      email: 'citra@example.com',
      role: 'guru',
      status: 'active',
    }),
    mapUserSnapshotData('guru-andi', {
      uid: 'guru-andi',
      namaLengkap: 'Andi Pratama, M.Pd.',
      email: 'andi@example.com',
      role: 'guru',
      status: 'active',
    }),
    mapUserSnapshotData('guru-pending', {
      uid: 'guru-pending',
      namaLengkap: 'Dina Pending, S.Pd.',
      email: 'dina@example.com',
      role: 'guru',
      status: 'pending',
    }),
  ];

  const records = [
    // Citra datang lebih akhir (07.30 WITA) dan belum absen pulang
    mapAbsenSnapshotData('guru-citra_2026-12-04', {
      uid: 'guru-citra',
      namaLengkap: 'Citra Dewi, S.Pd.',
      email: 'citra@example.com',
      tanggal: '2026-12-04',
      waktuDatang: new Date('2026-12-03T23:30:00.000Z'),
    }),
    // Akun guru yang sudah dihapus tetap tampil di Sudah absen datang (07.10 WITA) & sudah pulang 14.20 WITA
    mapAbsenSnapshotData('guru-terhapus_2026-12-04', {
      uid: 'guru-terhapus',
      namaLengkap: 'Eks Guru Terhapus, S.Pd.',
      email: 'terhapus@example.com',
      tanggal: '2026-12-04',
      waktuDatang: new Date('2026-12-03T23:10:00.000Z'),
      waktuPulang: new Date('2026-12-04T06:20:00.000Z'),
    }),
  ];

  // Mode HARI INI: yang belum absen pulang berstatus pending_today ("Belum pulang")
  const recapToday = buildDailyAbsensiRecap({
    records,
    teachers,
    excludeUids: ['admin-1'],
    searchQuery: '',
    isToday: true,
  });

  // 3 guru aktif (admin & pending tidak dihitung); Citra sudah absen -> 1 dari 3, belum absen 2
  assert.equal(recapToday.summary.totalActiveTeachers, 3);
  assert.equal(recapToday.summary.activeAttendedCount, 1);
  assert.equal(recapToday.summary.belumAbsenCount, 2);
  assert.equal(recapToday.summary.extraNonActiveCount, 1);
  // 1 dari 2 yang sudah absen datang sudah pulang
  assert.equal(recapToday.summary.sudahPulangCount, 1);
  assert.equal(recapToday.summary.totalRecordedCount, 2);

  // Sudah absen diurutkan dari paling awal (07.10 WITA dulu, lalu 07.30 WITA)
  assert.equal(recapToday.sudahAbsen.length, 2);
  assert.equal(
    recapToday.sudahAbsen[0].record.namaLengkap,
    'Eks Guru Terhapus, S.Pd.',
  );
  assert.equal(recapToday.sudahAbsen[0].jamDatangLabel, '07.10 WITA');
  assert.equal(recapToday.sudahAbsen[0].jamPulangLabel, '14.20 WITA');
  assert.equal(recapToday.sudahAbsen[0].pulangStatus, 'clocked_out');
  assert.equal(recapToday.sudahAbsen[0].isDeletedAccount, true);
  assert.equal(recapToday.sudahAbsen[1].record.namaLengkap, 'Citra Dewi, S.Pd.');
  assert.equal(recapToday.sudahAbsen[1].jamDatangLabel, '07.30 WITA');
  assert.equal(recapToday.sudahAbsen[1].jamPulangLabel, '');
  assert.equal(recapToday.sudahAbsen[1].pulangStatus, 'pending_today');
  assert.equal(recapToday.sudahAbsen[1].isDeletedAccount, false);

  // Mode TANGGAL SEBELUM HARI INI: yang belum absen pulang berstatus missed_past ("Tidak absen pulang")
  const recapPast = buildDailyAbsensiRecap({
    records,
    teachers,
    excludeUids: ['admin-1'],
    searchQuery: '',
    isToday: false,
  });
  assert.equal(recapPast.sudahAbsen[0].pulangStatus, 'clocked_out');
  assert.equal(recapPast.sudahAbsen[1].pulangStatus, 'missed_past');
  assert.equal(recapPast.summary.sudahPulangCount, 1);

  // Belum absen berisi guru active (Andi & Budi) terurut alfabetis
  assert.deepEqual(
    recapToday.belumAbsen.map((t) => t.namaLengkap),
    ['Andi Pratama, M.Pd.', 'Budi Santoso, S.Pd.'],
  );

  // Pencarian nama/email memfilter kedua daftar tanpa mengubah ringkasan total
  const filtered = buildDailyAbsensiRecap({
    records,
    teachers,
    excludeUids: ['admin-1'],
    searchQuery: 'budi@example',
    isToday: true,
  });
  assert.equal(filtered.summary.activeAttendedCount, 1);
  assert.equal(filtered.summary.sudahPulangCount, 1);
  assert.equal(filtered.filteredSudahAbsen.length, 0);
  assert.deepEqual(
    filtered.filteredBelumAbsen.map((t) => t.uid),
    ['guru-budi'],
  );
});

test('TeacherOnboardingPage mewajibkan dialog konfirmasi nama sebelum mengirim pendaftaran', () => {
  const onboardingSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TeacherOnboardingPage.tsx'),
    'utf8',
  );

  assert.match(onboardingSource, /'Daftar'/);
  assert.match(
    onboardingSource,
    /Apakah nama lengkap dan gelar Anda sudah benar\?/,
  );
  assert.match(onboardingSource, /Periksa Kembali/);
  assert.match(onboardingSource, /Ya, Sudah Benar/);
  assert.match(onboardingSource, /isSubmittingRef\.current/);
});

test('TeacherStatusPage: pending tidak punya tombol edit nama, tetapi tetap tampilkan info & Periksa Status Terbaru; rejected tampilkan alasan & ajukan ulang', () => {
  const statusPageSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/TeacherStatusPage.tsx'),
    'utf8',
  );
  const userProfileSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/userProfile.ts'),
    'utf8',
  );
  const securitySpecText = fs.readFileSync(
    path.resolve(process.cwd(), 'security_spec.md'),
    'utf8',
  );

  // Halaman pending maupun service tidak lagi menyediakan fungsi edit nama guru pending
  assert.doesNotMatch(statusPageSource, /Periksa dan Edit Nama/);
  assert.doesNotMatch(statusPageSource, /updatePendingTeacherName/);
  assert.doesNotMatch(statusPageSource, /Simpan Nama/);
  assert.doesNotMatch(userProfileSource, /updatePendingTeacherName/);
  assert.match(
    securitySpecText,
    /Guru berstatus `'pending'` \(maupun status lama `'menunggu'`\) \*\*tidak boleh\*\* mengubah nama/,
  );

  // Tetap menampilkan info pendaftaran, status peninjauan, dan tombol Periksa Status Terbaru
  assert.match(statusPageSource, /Pendaftaran Sedang Ditinjau Admin/);
  assert.match(statusPageSource, /Nama Lengkap Beserta Gelar/);
  assert.match(statusPageSource, /Email Google/);
  assert.match(statusPageSource, /Waktu Pendaftaran/);
  assert.match(statusPageSource, /Periksa Status Terbaru/);

  // Alur penolakan tetap menampilkan alasan admin dan form pengajuan ulang
  assert.match(statusPageSource, /Alasan Penolakan Admin/);
  assert.match(statusPageSource, /profile\.statusReason/);
  assert.match(statusPageSource, /resubmitRejectedRegistration/);
  assert.match(statusPageSource, /Ajukan Ulang Pendaftaran/);
});

test('Kartu admin & dialog hapus: pending hanya Setujui/Tolak/Riwayat, Hapus hanya akun active dengan alasan wajib dan identitas lengkap, Blokir dihapus dari kartu tanpa menghapus fungsi backend', () => {
  const adminUid = 'admin-utama-uid';

  // Pending: hanya Setujui, Tolak, Riwayat; tidak ada Hapus
  const pendingActions = getVisibleAdminCardActions(
    { uid: 'g-pending', docId: 'g-pending', role: 'guru', status: 'pending' },
    adminUid,
  );
  assert.deepEqual(pendingActions, {
    canApprove: true,
    canReject: true,
    canReactivate: false,
    canViewHistory: true,
    canDelete: false,
  });

  // Active: tampilkan Riwayat dan Hapus
  const activeActions = getVisibleAdminCardActions(
    { uid: 'g-active', docId: 'g-active', role: 'guru', status: 'active' },
    adminUid,
  );
  assert.deepEqual(activeActions, {
    canApprove: false,
    canReject: false,
    canReactivate: false,
    canViewHistory: true,
    canDelete: true,
  });

  // Rejected & Blocked tidak menampilkan tombol Hapus
  assert.equal(
    canDeleteTeacherAccount(
      { uid: 'g-rejected', docId: 'g-rejected', role: 'guru', status: 'rejected' },
      adminUid,
    ),
    false,
  );
  assert.equal(
    canDeleteTeacherAccount(
      { uid: 'g-blocked', docId: 'g-blocked', role: 'guru', status: 'blocked' },
      adminUid,
    ),
    false,
  );
  // Admin sendiri tidak pernah boleh dihapus
  assert.equal(
    canDeleteTeacherAccount(
      { uid: adminUid, docId: adminUid, role: 'admin', status: 'active' },
      adminUid,
    ),
    false,
  );

  // Validasi alasan penghapusan wajib tidak boleh kosong
  assert.ok(validateDeletionReason('') !== '');
  assert.ok(validateDeletionReason('   \n\t  ') !== '');
  assert.equal(
    validateDeletionReason('Guru mutasi ke madrasah lain.'),
    '',
  );
  assert.ok(
    validateDeletionReason('X'.repeat(STATUS_REASON_MAX_LENGTH + 1)) !== '',
  );

  const adminPageSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminAccountManagementPage.tsx'),
    'utf8',
  );
  const userProfileSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/userProfile.ts'),
    'utf8',
  );

  // Tombol Blokir langsung tidak ada di kartu/tabel akun, tetapi mekanisme status/backend tetap ada
  assert.doesNotMatch(adminPageSource, /<span>Blokir<\/span>/);
  assert.doesNotMatch(adminPageSource, /openActionDialog\(teacher,\s*'block'\)/);
  assert.match(userProfileSource, /resolveNextStatusForAdminAction/);
  assert.match(userProfileSource, /action === 'block'/);

  // Persetujuan, penolakan, dan riwayat aktivitas tetap ada
  assert.match(adminPageSource, /openActionDialog\(teacher,\s*'approve'\)/);
  assert.match(adminPageSource, /openActionDialog\(teacher,\s*'reject'\)/);
  assert.match(adminPageSource, /setHistoryModalUser\(teacher\)/);
  assert.match(adminPageSource, /Riwayat Aktivitas/);

  // Dialog hapus menampilkan identitas lengkap (nama + email) dan mewajibkan alasan penghapusan
  assert.match(adminPageSource, /id="delete-dialog-title"/);
  assert.match(adminPageSource, /deleteDialogUser\.namaLengkap/);
  assert.match(adminPageSource, /deleteDialogUser\.email/);
  assert.match(adminPageSource, /Alasan Penghapusan \(Wajib Diisi\)/);
  assert.match(adminPageSource, /validateDeletionReason\(deleteReason\)/);
  assert.match(adminPageSource, /disabled=\{isDeletingUser \|\| !deleteReason\.trim\(\)\}/);
  assert.match(userProfileSource, /targetUser\.status !== 'active'/);
  assert.match(userProfileSource, /validateDeletionReason\(reason\)/);
});

test('Dashboard guru: notifikasi tunggal 5 detik, sumber kebenaran dokumen, kartu Absensi hari ini tanpa duplikasi, dan aksesibilitas', () => {
  const dashboardSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/Dashboard.tsx'),
    'utf8',
  );
  const absensiSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/absensi.ts'),
    'utf8',
  );

  // Signature dokumen membedakan perubahan datang, pulang, dan penghapusan
  const sigEmpty = buildAbsenDocSignature(null);
  const sigDatang = buildAbsenDocSignature({
    id: 'u1_2026-12-07',
    uid: 'u1',
    namaLengkap: 'Guru',
    email: 'g@example.com',
    tanggal: '2026-12-07',
    waktuDatang: new Date('2026-12-07T00:00:00Z'),
  });
  const sigPulang = buildAbsenDocSignature({
    id: 'u1_2026-12-07',
    uid: 'u1',
    namaLengkap: 'Guru',
    email: 'g@example.com',
    tanggal: '2026-12-07',
    waktuDatang: new Date('2026-12-07T00:00:00Z'),
    waktuPulang: new Date('2026-12-07T08:00:00Z'),
  });
  assert.notEqual(sigEmpty, sigDatang);
  assert.notEqual(sigDatang, sigPulang);

  // Tidak ada lagi teks kotak besar berulang "Sudah absen datang pukul ..." atau "Sudah absen pulang pukul ..."
  assert.doesNotMatch(dashboardSource, /Sudah absen datang pukul/);
  assert.doesNotMatch(dashboardSource, /Sudah absen pulang pukul/);

  // Satu kartu "Absensi hari ini" dengan blok Datang (#1E5BD8) & Pulang (#92400E / #FEF3C7) berdampingan
  assert.match(dashboardSource, /Absensi hari ini/);
  assert.match(dashboardSource, /#1E5BD8/);
  assert.match(dashboardSource, /#92400E/);
  assert.match(dashboardSource, /#FEF3C7/);
  assert.match(dashboardSource, /LogIn/);
  assert.match(dashboardSource, /LogOut/);
  assert.match(dashboardSource, /Belum/);
  assert.match(dashboardSource, /Absen datang dulu\./);
  assert.match(dashboardSource, /Absensi hari ini selesai\. Terima kasih\./);

  // Satu state notifikasi sementara 5 detik & pemulihan server pada layanan absensi
  assert.match(dashboardSource, /NOTIFICATION_AUTO_DISMISS_MS = 5000/);
  assert.match(dashboardSource, /const \[notification, setNotification\]/);
  assert.match(absensiSource, /resolveCommittedAbsenDoc/);

  // Pencegahan seleksi teks kecuali nama & email, target ketuk >= 44px, reduced motion
  assert.match(dashboardSource, /select-none/);
  assert.match(dashboardSource, /select-text">\{profile\.namaLengkap\}/);
  assert.match(dashboardSource, /select-text[\s\S]*\{profile\.email\}/);
  assert.match(dashboardSource, /min-h-\[44px\]/);
  assert.match(dashboardSource, /motion-reduce:transition-none/);
});

test('Koreksi Absen admin: ID deterministik absensiLog, validasi alasan 3-500 karakter, modal koreksi, dan Riwayat Koreksi', () => {
  const datangDate = new Date('2026-12-07T00:10:00.000Z');
  const pulangDate = new Date('2026-12-07T08:28:00.000Z');

  assert.equal(
    buildAbsensiLogId('guru1_2026-12-07', 'hapus_jam_pulang', pulangDate),
    `guru1_2026-12-07_p_${pulangDate.getTime()}`,
  );
  assert.equal(
    buildAbsensiLogId('guru1_2026-12-07', 'hapus_absen', datangDate),
    `guru1_2026-12-07_d_${datangDate.getTime()}`,
  );
  assert.throws(() =>
    buildAbsensiLogId('guru1_2026-12-07', 'hapus_absen', null),
  );

  assert.ok(validateAbsensiCorrectionReason('') !== '');
  assert.ok(validateAbsensiCorrectionReason('ab') !== '');
  assert.equal(
    validateAbsensiCorrectionReason('Salah tekan tombol pulang'),
    '',
  );
  assert.ok(
    validateAbsensiCorrectionReason(
      'X'.repeat(ABSENSI_LOG_REASON_MAX_LENGTH + 1),
    ) !== '',
  );
  assert.equal(ABSENSI_LOG_REASON_MIN_LENGTH, 3);
  assert.equal(getAbsensiCorrectionLabel('hapus_jam_pulang'), 'Hapus jam pulang');
  assert.equal(getAbsensiCorrectionLabel('hapus_absen'), 'Hapus absen hari ini');

  const mappedLog = mapAbsensiLogSnapshotData('log-1', {
    absenId: 'guru1_2026-12-07',
    targetUid: 'guru1',
    targetName: 'Ahmad Fauzi, S.Pd.',
    targetEmail: 'ahmad@example.com',
    tanggal: '2026-12-07',
    jenis: 'hapus_jam_pulang',
    alasan: 'Keliru absen pulang',
    dikoreksiOlehUid: 'admin-1',
    dikoreksiOlehEmail: PRIMARY_ADMIN_EMAIL,
  });
  assert.equal(mappedLog.jenis, 'hapus_jam_pulang');
  assert.equal(mappedLog.waktuPulangAsal, null);

  const adminAbsensiSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminAbsensiRecapTab.tsx'),
    'utf8',
  );
  const recapServiceSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/absensiRecap.ts'),
    'utf8',
  );

  assert.match(adminAbsensiSource, /<span>Koreksi<\/span>/);
  assert.match(adminAbsensiSource, /Hapus jam pulang/);
  assert.match(adminAbsensiSource, /Hapus absen hari ini/);
  assert.match(adminAbsensiSource, /Alasan \(wajib diisi\)/);
  assert.match(
    adminAbsensiSource,
    /Koreksi ini permanen dan akan tercatat dengan nama admin dan alasannya\. Lanjutkan\?/,
  );
  assert.match(adminAbsensiSource, /Menyimpan\.\.\./);
  assert.match(
    adminAbsensiSource,
    /Koreksi belum tersimpan\. Periksa internet lalu coba lagi\./,
  );
  assert.match(adminAbsensiSource, /Riwayat Koreksi/);
  assert.match(recapServiceSource, /deleteField\(\)/);
  assert.match(recapServiceSource, /writeBatch\(db\)/);
  assert.match(recapServiceSource, /absensiLog/);
});


