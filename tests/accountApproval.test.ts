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
  ABSEN_GPS_SETTLE_MS,
  ABSEN_GPS_TIMEOUT_MS,
  AbsenLocationCheckError,
  MAX_ABSEN_GPS_ACCURACY_METER,
  buildAbsenDocId,
  buildAbsenDocSignature,
  buildAbsensiLogId,
  calculateEquirectangularDistanceMeters,
  evaluateAbsenLocationCheck,
  extractAbsenLokasi,
  formatWitaDateKey,
  formatWitaJamMenit,
  formatWitaTanggalLengkap,
  getAbsensiCorrectionLabel,
  mapAbsenGeolocationErrorMessage,
  mapAbsenSnapshotData,
  mapAbsensiLogSnapshotData,
  sampleGpsPositionWithWatch,
  validateAbsensiCorrectionReason,
  verifyTeacherLocationWithDeps,
  type GeolocationLike,
} from '../src/services/absensiHelpers.ts';
import {
  buildDailyAbsensiRecap,
  clampWitaDateKey,
  formatWitaDateKeyToLongLabel,
  getYesterdayWitaDateKey,
} from '../src/services/absensiRecapHelpers.ts';
import {
  DEFAULT_RADIUS_METER,
  GPS_TIMEOUT_MS,
  MAX_GPS_ACCURACY_METER,
  MAX_RADIUS_METER,
  MIN_RADIUS_METER,
  POOR_GPS_ACCURACY_WARNING,
  SCHOOL_CANDIDATE_CONFIRMATION_MESSAGE,
  SCHOOL_LOCATION_CONFIRMATION_MESSAGE,
  SCHOOL_LOCATION_RADIUS_HELPER_MESSAGE,
  SCHOOL_LOCATION_RESET_CONFIRMATION_MESSAGE,
  buildGoogleMapsLocationUrl,
  buildRadiusOnlyUpdateCoordinates,
  captureSchoolGpsPositionWithWatch,
  classifyCoordinateVerificationStatus,
  classifyFirestoreWriteError,
  formatAccuracyMeters,
  formatCoordinate6,
  formatWitaDateTimeLabel,
  getCandidateSourceLabel,
  getResetLocationErrorMessage,
  getSaveLocationErrorMessage,
  isGpsAccuracyAcceptable,
  mapGeolocationErrorMessage,
  mapSchoolLocationCandidateSnapshotData,
  mapSchoolLocationSnapshotData,
  parseCoordinateInput,
  parseRadiusMeterInput,
  resetSchoolLocationWithDeps,
  validateManualCoordinateInputs,
  validateSchoolCoordinates,
  validateSchoolRadius,
} from '../src/services/schoolLocationHelpers.ts';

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
  assert.ok(blueprint.firestore['/pengaturan/{docId}']);
  assert.ok(blueprint.entities.AbsensiDatang.properties.waktuPulang);
  assert.ok(blueprint.entities.AbsensiLogEntry);
  assert.ok(blueprint.entities.LokasiSekolah);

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
    /match \/absensi\/\{absenId\}[\s\S]*allow update:[\s\S]*!?\('waktuPulang' in existing\(\)\)[\s\S]*affectedKeys\(\)\.hasOnly\(\['waktuPulang', 'lokasiPulang'\]\)[\s\S]*incoming\(\)\.waktuPulang == request\.time/,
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
  assert.match(guruUpdateSection, /!\('lokasiPulang' in existing\(\)\)/);
  assert.match(guruUpdateSection, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAll\(\['waktuPulang', 'lokasiPulang'\]\)/);
  assert.match(guruUpdateSection, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['waktuPulang', 'lokasiPulang'\]\)/);
  assert.match(guruUpdateSection, /incoming\(\)\.waktuPulang == request\.time/);
  assert.match(guruUpdateSection, /isValidAbsensiLokasi\(incoming\(\)\.lokasiPulang\)/);
  assert.match(guruUpdateSection, /isWithinSchoolRadius\(incoming\(\)\.lokasiPulang\)/);
  assert.match(guruUpdateSection, /existing\(\)\.tanggal == formatWitaDate\(request\.time \+ duration\.value\(8, 'h'\)\)/);
  assert.match(guruUpdateSection, /request\.time >= existing\(\)\.waktuDatang/);

  // allow update admin hanya boleh menghapus field waktuPulang & lokasiPulang dan wajib atomik dengan /absensiLog (_p_)
  assert.match(adminUpdateSection, /isPrimaryAdmin\(\)/);
  assert.match(adminUpdateSection, /isValidAbsensi\(incoming\(\)\)/);
  assert.match(adminUpdateSection, /!\('waktuPulang' in incoming\(\)\)/);
  assert.match(adminUpdateSection, /!\('lokasiPulang' in incoming\(\)\)/);
  assert.match(adminUpdateSection, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['waktuPulang', 'lokasiPulang'\]\)/);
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

test('Pengaturan Lokasi Sekolah: helper GPS/radius, tab Pengaturan admin, dan aturan /pengaturan/lokasiSekolah', () => {
  assert.equal(DEFAULT_RADIUS_METER, 50);
  assert.equal(MIN_RADIUS_METER, 15);
  assert.equal(MAX_RADIUS_METER, 500);
  assert.equal(MAX_GPS_ACCURACY_METER, 25);
  assert.equal(GPS_TIMEOUT_MS, 15000);

  // Validasi koordinat & radius
  assert.equal(validateSchoolCoordinates(-8.583069, 116.116543), '');
  assert.ok(validateSchoolCoordinates(-91, 116) !== '');
  assert.ok(validateSchoolCoordinates(-8.5, 181) !== '');
  assert.ok(validateSchoolCoordinates(Number.NaN, 116) !== '');

  assert.equal(parseRadiusMeterInput(' 15 '), 15);
  assert.equal(parseRadiusMeterInput(''), null);
  assert.equal(validateSchoolRadius(15), '');
  assert.equal(validateSchoolRadius(150), '');
  assert.equal(validateSchoolRadius(500), '');
  assert.ok(validateSchoolRadius(14) !== '');
  assert.ok(validateSchoolRadius(501) !== '');

  // Validasi akurasi GPS admin <= 25m (21 m diterima, > 25 m ditolak)
  assert.equal(isGpsAccuracyAcceptable(0), true);
  assert.equal(isGpsAccuracyAcceptable(11.4), true);
  assert.equal(isGpsAccuracyAcceptable(15), true);
  assert.equal(isGpsAccuracyAcceptable(21), true);
  assert.equal(isGpsAccuracyAcceptable(25), true);
  assert.equal(isGpsAccuracyAcceptable(25.1), false);
  assert.equal(isGpsAccuracyAcceptable(26), false);
  assert.equal(isGpsAccuracyAcceptable(-1), false);
  assert.equal(isGpsAccuracyAcceptable(Number.NaN), false);

  // Format koordinat 6 desimal, tautan Maps, akurasi, dan waktu WITA
  assert.equal(formatCoordinate6(-8.5830694), '-8.583069');
  assert.equal(formatAccuracyMeters(18.6), '19 meter');
  assert.equal(
    buildGoogleMapsLocationUrl(-8.5830694, 116.1165432),
    'https://www.google.com/maps?q=-8.583069,116.116543',
  );
  const witaLabel = formatWitaDateTimeLabel(
    new Date('2026-12-07T11:30:00.000Z'),
  );
  assert.match(witaLabel, /WITA$/);
  assert.match(witaLabel, /19[.:]30/);

  // Pesan error geolocation ramah tanpa detail teknis
  for (const code of [1, 2, 3, undefined]) {
    const msg = mapGeolocationErrorMessage(code);
    assert.ok(msg.length > 10);
    assert.doesNotMatch(msg, /PERMISSION_DENIED|TIMEOUT|GeolocationPositionError/);
  }

  // Input koordinat manual (latitude & longitude), parsing koma/titik, dan klasifikasi verifikasi
  assert.equal(parseCoordinateInput(' -8.583069 '), -8.583069);
  assert.equal(parseCoordinateInput('-8,583069'), -8.583069);
  assert.equal(parseCoordinateInput('116.116543'), 116.116543);
  assert.equal(parseCoordinateInput('abc'), null);
  assert.equal(parseCoordinateInput(''), null);

  const manualValid = validateManualCoordinateInputs('-8.583069', '116.116543');
  assert.equal(manualValid.ok, true);
  if (manualValid.ok) {
    assert.equal(manualValid.lat, -8.583069);
    assert.equal(manualValid.lng, 116.116543);
  }
  assert.equal(validateManualCoordinateInputs('-91', '116').ok, false);
  assert.equal(validateManualCoordinateInputs('-8.5', '181').ok, false);
  assert.equal(validateManualCoordinateInputs('', '116').ok, false);

  assert.deepEqual(
    classifyCoordinateVerificationStatus({ source: 'gps', accuracyMeter: 12 }),
    { statusVerifikasi: 'verified', sumber: 'gps_akurat' },
  );
  assert.deepEqual(
    classifyCoordinateVerificationStatus({ source: 'gps', accuracyMeter: 45 }),
    { statusVerifikasi: 'unverified', sumber: 'gps_kurang_akurat' },
  );
  assert.deepEqual(
    classifyCoordinateVerificationStatus({ source: 'manual', accuracyMeter: null }),
    { statusVerifikasi: 'unverified', sumber: 'manual' },
  );
  assert.equal(getCandidateSourceLabel('manual', null), 'Input manual');
  assert.equal(
    getCandidateSourceLabel('gps_kurang_akurat', 48),
    'GPS belum akurat (± 48 meter)',
  );

  // Mapping snapshot lokasiSekolah (data lama 6 field tetap kompatibel penuh)
  const validMapped = mapSchoolLocationSnapshotData('lokasiSekolah', {
    lat: -8.583069,
    lng: 116.116543,
    radiusMeter: 150,
    diaturOlehUid: 'admin-1',
    diaturOlehEmail: PRIMARY_ADMIN_EMAIL,
    diaturPada: new Date('2026-12-07T02:00:00.000Z'),
  });
  assert.ok(validMapped);
  assert.equal(validMapped.radiusMeter, 150);
  assert.equal(
    mapSchoolLocationSnapshotData('lokasiSekolah', {
      lat: -99,
      lng: 116,
      radiusMeter: 150,
    }),
    null,
  );

  // Mapping snapshot draf kandidatLokasiSekolah (statusVerifikasi: 'unverified')
  const validCandidate = mapSchoolLocationCandidateSnapshotData(
    'kandidatLokasiSekolah',
    {
      lat: -8.5831,
      lng: 116.1166,
      radiusMeter: 15,
      statusVerifikasi: 'unverified',
      sumber: 'manual',
      akurasiMeter: null,
      diaturOlehUid: 'admin-1',
      diaturOlehEmail: PRIMARY_ADMIN_EMAIL,
      diaturPada: new Date('2026-12-07T02:00:00.000Z'),
    },
  );
  assert.ok(validCandidate);
  assert.equal(validCandidate.statusVerifikasi, 'unverified');
  assert.equal(validCandidate.sumber, 'manual');
  assert.equal(validCandidate.akurasiMeter, null);

  // Verifikasi komponen UI & service
  const adminPageSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminAccountManagementPage.tsx'),
    'utf8',
  );
  const settingsTabSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminSettingsTab.tsx'),
    'utf8',
  );
  const schoolLocationServiceSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/schoolLocation.ts'),
    'utf8',
  );
  const schoolLocationHelpersSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/schoolLocationHelpers.ts'),
    'utf8',
  );
  const absensiHelpersSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/absensiHelpers.ts'),
    'utf8',
  );
  const dashboardSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/Dashboard.tsx'),
    'utf8',
  );
  const absensiServiceSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/absensi.ts'),
    'utf8',
  );
  const rulesText = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8',
  );

  // Tab Pengaturan di samping Akun Guru & Absensi
  assert.match(adminPageSource, /<span>Pengaturan<\/span>/);
  assert.match(adminPageSource, /AdminSettingsTab/);

  // Kartu Lokasi Sekolah: reset lokasi, mode GPS <= 25 m / 15 dtk, input manual, & konfirmasi
  assert.match(settingsTabSource, /Lokasi Sekolah/);
  assert.match(settingsTabSource, /Lokasi sekolah belum diatur\./);
  assert.match(settingsTabSource, /Lihat di Google Maps/);
  assert.match(settingsTabSource, /Pratinjau di Google Maps/);
  assert.match(settingsTabSource, /target="_blank"/);
  assert.match(settingsTabSource, /Reset Lokasi Sekolah/);
  assert.match(settingsTabSource, /Konfirmasi Reset Lokasi Sekolah/);
  assert.match(settingsTabSource, /SCHOOL_LOCATION_RESET_CONFIRMATION_MESSAGE/);
  assert.match(settingsTabSource, /resetSchoolLocation/);
  assert.match(settingsTabSource, /resetError/);
  assert.match(settingsTabSource, /getResetLocationErrorMessage/);
  assert.match(settingsTabSource, /getSaveLocationErrorMessage/);
  assert.match(settingsTabSource, /Gunakan lokasi saya sekarang/);
  assert.match(settingsTabSource, /Input Manual \(Latitude &amp; Longitude\)/);
  assert.match(settingsTabSource, /manual-school-lat/);
  assert.match(settingsTabSource, /manual-school-lng/);
  assert.match(settingsTabSource, /Belum Terverifikasi/);
  assert.match(settingsTabSource, /Simpan sebagai Draf \(Belum Terverifikasi\)/);
  assert.match(settingsTabSource, /Verifikasi &amp; Aktifkan/);
  assert.match(POOR_GPS_ACCURACY_WARNING, /lebih dari 25 meter/i);
  assert.match(POOR_GPS_ACCURACY_WARNING, /belum memadai/i);
  assert.match(SCHOOL_LOCATION_RESET_CONFIRMATION_MESSAGE, /belum diatur/i);
  assert.match(settingsTabSource, /Radius Aktif/);
  assert.match(settingsTabSource, /SCHOOL_LOCATION_RADIUS_HELPER_MESSAGE/);
  assert.match(settingsTabSource, /buildRadiusOnlyUpdateCoordinates/);
  assert.equal(
    SCHOOL_LOCATION_RADIUS_HELPER_MESSAGE,
    'Radius area ceklok sementara 50 meter. Guru dapat melakukan absensi selama berada dalam area yang ditentukan.',
  );
  assert.match(settingsTabSource, /Radius \(meter\)/);
  assert.match(settingsTabSource, /Simpan Lokasi Sekolah/);
  assert.match(settingsTabSource, /SCHOOL_LOCATION_CONFIRMATION_MESSAGE/);
  assert.match(settingsTabSource, /SCHOOL_CANDIDATE_CONFIRMATION_MESSAGE/);
  assert.equal(
    SCHOOL_LOCATION_CONFIRMATION_MESSAGE,
    'Lokasi ini akan menjadi acuan absen guru. Pastikan titik yang dipilih sudah sesuai. Lanjutkan?',
  );
  assert.match(
    SCHOOL_CANDIDATE_CONFIRMATION_MESSAGE,
    /Belum Terverifikasi/,
  );
  assert.match(settingsTabSource, /Menyimpan\.\.\./);
  assert.match(settingsTabSource, /Mereset\.\.\./);
  assert.match(settingsTabSource, /isSavingRef\.current/);

  // Konfigurasi Geolocation berulang (watchPosition, clearWatch, 15 detik, <= 25 m), reset terverifikasi server, & lokasiSekolah
  assert.match(schoolLocationServiceSource, /captureSchoolGpsPositionWithWatch/);
  assert.match(schoolLocationServiceSource, /resetSchoolLocation/);
  assert.match(schoolLocationServiceSource, /resetSchoolLocationWithDeps/);
  assert.match(schoolLocationServiceSource, /getDocFromServer/);
  assert.match(schoolLocationServiceSource, /deleteDoc\(locationDocRef\)/);
  assert.match(schoolLocationHelpersSource, /sampleGpsPositionWithWatch/);
  assert.match(schoolLocationHelpersSource, /MAX_GPS_ACCURACY_METER\s*=\s*25/);
  assert.match(schoolLocationHelpersSource, /GPS_TIMEOUT_MS\s*=\s*15000/);
  assert.match(absensiHelpersSource, /enableHighAccuracy:\s*true/);
  assert.match(absensiHelpersSource, /maximumAge:\s*0/);
  assert.match(absensiHelpersSource, /watchPosition/);
  assert.match(absensiHelpersSource, /clearWatch/);
  assert.match(schoolLocationServiceSource, /'pengaturan'|SCHOOL_LOCATION_COLLECTION/);
  assert.match(schoolLocationServiceSource, /'lokasiSekolah'|SCHOOL_LOCATION_DOC_ID/);
  assert.match(schoolLocationServiceSource, /'kandidatLokasiSekolah'|SCHOOL_CANDIDATE_DOC_ID/);
  assert.match(schoolLocationServiceSource, /saveSchoolCandidateLocation/);
  assert.match(schoolLocationServiceSource, /promoteSchoolCandidateToActive/);
  assert.match(schoolLocationServiceSource, /diaturPada:\s*serverTimestamp\(\)/);

  // Pengaturan lokasi sekolah terhubung ke cek lokasi absensi melalui service absensi HANYA ke lokasiSekolah (bukan kandidat)
  assert.match(absensiServiceSource, /SCHOOL_LOCATION_DOC_ID/);
  assert.doesNotMatch(absensiServiceSource, /kandidatLokasiSekolah|SCHOOL_CANDIDATE_DOC_ID/);
  assert.doesNotMatch(dashboardSource, /schoolLocation\.ts|saveSchoolLocation|kandidatLokasiSekolah/);

  // Rules /pengaturan/{docId} memuat lokasiSekolah (aktif, bisa direset Admin Utama) & kandidatLokasiSekolah (admin-only draf)
  assert.match(rulesText, /function isValidLokasiSekolah\(data\)/);
  assert.match(rulesText, /function isValidLokasiSekolahCandidate\(data\)/);
  assert.match(rulesText, /match \/pengaturan\/\{docId\}/);
  const pengaturanBlock =
    rulesText.match(/match \/pengaturan\/\{docId\}[\s\S]*$/)?.[0] ?? '';
  assert.match(pengaturanBlock, /docId == 'lokasiSekolah'/);
  assert.match(pengaturanBlock, /docId == 'kandidatLokasiSekolah'/);
  assert.match(pengaturanBlock, /allow list:\s*if false;/);
  assert.match(pengaturanBlock, /allow create, update:\s*if isPrimaryAdmin\(\)/);
  assert.match(pengaturanBlock, /allow delete:\s*if isPrimaryAdmin\(\)/);
  assert.match(pengaturanBlock, /\(docId == 'lokasiSekolah' \|\| docId == 'kandidatLokasiSekolah'\)/);
  assert.match(pengaturanBlock, /data\.status == 'active'/);
});

test('Penghentian listener Firestore sebelum signOut mencegah error permission-denied saat auth null', () => {
  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8',
  );
  const adminPageSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminAccountManagementPage.tsx'),
    'utf8',
  );
  const absensiTabSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminAbsensiRecapTab.tsx'),
    'utf8',
  );
  const settingsTabSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/AdminSettingsTab.tsx'),
    'utf8',
  );
  const dashboardSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/Dashboard.tsx'),
    'utf8',
  );

  // App.tsx menandai isSigningOut sebelum memanggil signOut(auth) dan meneruskan isSessionActive
  assert.match(appSource, /setIsSigningOut\(true\)/);
  assert.match(appSource, /isSessionActive=\{Boolean\(user\) && !isSigningOut\}/);
  assert.match(appSource, /if \(isCancelled \|\| !auth\.currentUser\) return;/);

  // AdminAccountManagementPage memantau onAuthStateChanged, menahan listener saat logout, & melewati error saat !auth.currentUser
  assert.match(adminPageSource, /onAuthStateChanged\(auth,/);
  assert.match(adminPageSource, /const canSubscribeAdminData = isSessionActive && !isLoggingOut && hasActiveAuth;/);
  assert.match(adminPageSource, /if \(!canSubscribeAdminData\) return;/);
  assert.match(adminPageSource, /if \(!auth\.currentUser \|\| !canSubscribeAdminDataRef\.current\)/);

  // Sub-komponen ber-listener juga berhenti berlangganan saat isSessionActive false
  assert.match(absensiTabSource, /if \(!isSessionActive\) return;/);
  assert.match(absensiTabSource, /if \(!isMounted \|\| !auth\.currentUser\) return;/);
  assert.match(settingsTabSource, /if \(!isSessionActive\) return;/);
  assert.match(settingsTabSource, /if \(!isMounted \|\| !auth\.currentUser\) return;/);
  assert.match(dashboardSource, /if \(!isSessionActive \|\| isLoggingOut\) return;/);
  assert.match(dashboardSource, /if \(!isMounted \|\| !auth\.currentUser\) return;/);
});

test('Cek lokasi Absen Datang & Absen Pulang: radius ceklok 15 m, akurasi maks 25 m, timeout 15 detik, dan kompatibilitas dokumen lama', () => {
  assert.equal(MAX_ABSEN_GPS_ACCURACY_METER, 25);
  assert.equal(ABSEN_GPS_TIMEOUT_MS, 15000);
  assert.ok(ABSEN_GPS_SETTLE_MS > 0 && ABSEN_GPS_SETTLE_MS < ABSEN_GPS_TIMEOUT_MS);

  const schoolLat = -8.583069;
  const schoolLng = 116.116543;

  // Titik tepat sama berjarak 0 meter
  assert.equal(
    calculateEquirectangularDistanceMeters(schoolLat, schoolLng, schoolLat, schoolLng),
    0,
  );

  // Sekitar +0.000108 derajat lintang ~ 12 meter (di dalam radius ceklok 15 m)
  const dist12 = calculateEquirectangularDistanceMeters(
    schoolLat + 0.000108,
    schoolLng,
    schoolLat,
    schoolLng,
  );
  assert.ok(dist12 > 11 && dist12 < 13, `Harus sekitar 12 m, didapat ${dist12}`);

  // Sekitar +0.00018 derajat lintang ~ 20 meter (di luar radius ceklok 15 m)
  const dist20 = calculateEquirectangularDistanceMeters(
    schoolLat + 0.00018,
    schoolLng,
    schoolLat,
    schoolLng,
  );
  assert.ok(dist20 > 19 && dist20 < 21, `Harus sekitar 20 m, didapat ${dist20}`);

  // Evaluasi valid: guru berada dalam radius 15 meter dan akurasi <= 25 m
  const okRes = evaluateAbsenLocationCheck({
    userLat: schoolLat + 0.000108,
    userLng: schoolLng,
    akurasiMeter: 12,
    schoolLat,
    schoolLng,
    radiusMeter: 15,
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.lokasi.akurasiMeter, 12);
    assert.equal(
      okRes.message,
      'Lokasi sesuai. Silakan lanjutkan absensi.',
    );
  }

  // Batas tepat akurasi 25 m diterima
  const exactAccRes = evaluateAbsenLocationCheck({
    userLat: schoolLat,
    userLng: schoolLng,
    akurasiMeter: 25,
    schoolLat,
    schoolLng,
    radiusMeter: 15,
  });
  assert.equal(exactAccRes.ok, true);

  // Akurasi > 25 m ditolak dengan pesan ramah persis (walau koordinat berada di titik sekolah)
  const poorAccRes = evaluateAbsenLocationCheck({
    userLat: schoolLat,
    userLng: schoolLng,
    akurasiMeter: 26,
    schoolLat,
    schoolLng,
    radiusMeter: 15,
  });
  assert.equal(poorAccRes.ok, false);
  if (!poorAccRes.ok) {
    assert.equal(
      poorAccRes.message,
      'Lokasi belum cukup akurat. Silakan aktifkan GPS dan coba kembali di area terbuka.',
    );
  }

  // Guru berada di luar radius 15 meter ditolak dengan pesan ramah persis
  const farRes = evaluateAbsenLocationCheck({
    userLat: schoolLat + 0.0002,
    userLng: schoolLng,
    akurasiMeter: 10,
    schoolLat,
    schoolLng,
    radiusMeter: 15,
  });
  assert.equal(farRes.ok, false);
  if (!farRes.ok) {
    assert.equal(
      farRes.message,
      'Anda berada di luar area ceklok. Silakan mendekat ke titik absensi di depan kantor.',
    );
  }

  // Koordinat tidak valid ditolak dengan pesan GPS tidak akurat persis
  const invalidCoordsRes = evaluateAbsenLocationCheck({
    userLat: Number.NaN,
    userLng: schoolLng,
    akurasiMeter: 10,
    schoolLat,
    schoolLng,
    radiusMeter: 15,
  });
  assert.equal(invalidCoordsRes.ok, false);
  if (!invalidCoordsRes.ok) {
    assert.equal(
      invalidCoordsRes.message,
      'Lokasi belum cukup akurat. Silakan aktifkan GPS dan coba kembali di area terbuka.',
    );
  }

  // Pemetaan error geolocation API (izin ditolak vs GPS tidak akurat/timeout)
  assert.equal(
    mapAbsenGeolocationErrorMessage(1),
    'Izin akses lokasi diperlukan untuk melakukan absensi. Silakan aktifkan izin lokasi.',
  );
  assert.equal(
    mapAbsenGeolocationErrorMessage(2),
    'Lokasi belum cukup akurat. Silakan aktifkan GPS dan coba kembali di area terbuka.',
  );
  assert.equal(
    mapAbsenGeolocationErrorMessage(3),
    'Lokasi belum cukup akurat. Silakan aktifkan GPS dan coba kembali di area terbuka.',
  );

  // Kompatibilitas dokumen absensi lama (tanpa lokasi) dan baru (dengan lokasi)
  const legacySnap = mapAbsenSnapshotData('u1_2026-12-01', {
    uid: 'u1',
    namaLengkap: 'Guru Lama',
    email: 'lama@example.com',
    tanggal: '2026-12-01',
    waktuDatang: { seconds: 1000, nanoseconds: 0 },
  });
  assert.equal(legacySnap.lokasiDatang, undefined);
  assert.equal(legacySnap.lokasiPulang, undefined);

  const validLokasi = extractAbsenLokasi({
    lat: schoolLat,
    lng: schoolLng,
    akurasiMeter: 12.5,
  });
  assert.deepEqual(validLokasi, {
    lat: schoolLat,
    lng: schoolLng,
    akurasiMeter: 12.5,
  });
  assert.equal(
    extractAbsenLokasi({ lat: 95, lng: schoolLng, akurasiMeter: 10 }),
    undefined,
  );
});

test('Kontrak alur cek lokasi Absen Datang & Pulang pada service, Dashboard, koreksi admin, rules, blueprint, dan security_spec', () => {
  const absensiHelpersSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/absensiHelpers.ts'),
    'utf8',
  );
  const absensiSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/absensi.ts'),
    'utf8',
  );
  const absensiRecapSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/absensiRecap.ts'),
    'utf8',
  );
  const dashboardSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/Dashboard.tsx'),
    'utf8',
  );
  const rulesText = fs.readFileSync(
    path.resolve(process.cwd(), 'firestore.rules'),
    'utf8',
  );
  const blueprintText = fs.readFileSync(
    path.resolve(process.cwd(), 'firebase-blueprint.json'),
    'utf8',
  );
  const specText = fs.readFileSync(
    path.resolve(process.cwd(), 'security_spec.md'),
    'utf8',
  );

  // Pesan standar ceklok tersentralisasi di absensiHelpers.ts tanpa duplikasi
  assert.match(absensiHelpersSource, /Mengecek lokasi\.\.\./);
  assert.match(
    absensiHelpersSource,
    /Lokasi sesuai\. Silakan lanjutkan absensi\./,
  );
  assert.match(
    absensiHelpersSource,
    /Anda berada di luar area ceklok\. Silakan mendekat ke titik absensi di depan kantor\./,
  );
  assert.match(
    absensiHelpersSource,
    /Lokasi belum cukup akurat\. Silakan aktifkan GPS dan coba kembali di area terbuka\./,
  );
  assert.match(
    absensiHelpersSource,
    /Izin akses lokasi diperlukan untuk melakukan absensi\. Silakan aktifkan izin lokasi\./,
  );
  assert.match(
    absensiHelpersSource,
    /Lokasi ceklok belum diatur oleh admin\. Absensi belum dapat dilakukan\./,
  );

  // absensiHelpers & absensi.ts wajib memakai watchPosition (enableHighAccuracy, maximumAge: 0) dan cek lokasi sebelum setDoc/updateDoc
  assert.match(absensiHelpersSource, /watchPosition/);
  assert.match(absensiHelpersSource, /clearWatch/);
  assert.match(absensiHelpersSource, /enableHighAccuracy:\s*true/);
  assert.match(absensiHelpersSource, /maximumAge:\s*0/);
  assert.match(absensiSource, /verifyTeacherWithinSchoolLocation/);
  assert.match(absensiSource, /verifyTeacherLocationWithDeps/);
  assert.match(absensiSource, /ABSEN_SCHOOL_LOCATION_NOT_CONFIGURED_MESSAGE/);
  assert.match(
    absensiSource,
    /submitAbsenDatang[\s\S]*verifyTeacherWithinSchoolLocation\(\)[\s\S]*setDoc\(/,
  );
  assert.match(
    absensiSource,
    /submitAbsenPulang[\s\S]*verifyTeacherWithinSchoolLocation\(\)[\s\S]*updateDoc\(/,
  );
  assert.match(
    absensiSource,
    /lokasiDatang:\s*\{\s*lat:\s*lokasiDatang\.lat,\s*lng:\s*lokasiDatang\.lng,\s*akurasiMeter:\s*lokasiDatang\.akurasiMeter/,
  );
  assert.match(
    absensiSource,
    /lokasiPulang:\s*\{\s*lat:\s*lokasiPulang\.lat,\s*lng:\s*lokasiPulang\.lng,\s*akurasiMeter:\s*lokasiPulang\.akurasiMeter/,
  );

  // Dashboard menampilkan status "Mengecek lokasi..." dan pesan "Lokasi sesuai..." saat tahap saving
  assert.match(dashboardSource, /ABSEN_CHECKING_LOCATION_MESSAGE/);
  assert.match(dashboardSource, /ABSEN_LOCATION_MATCHED_MESSAGE/);
  assert.match(dashboardSource, /AbsenLocationCheckError/);
  assert.match(dashboardSource, /datangStage/);
  assert.match(dashboardSource, /pulangStage/);

  // Koreksi admin hapus_jam_pulang menghapus waktuPulang dan lokasiPulang sekaligus
  assert.match(absensiRecapSource, /waktuPulang:\s*deleteField\(\)/);
  assert.match(absensiRecapSource, /lokasiPulang:\s*deleteField\(\)/);

  // Rules memuat batas minimal radius 15 meter, akurasi maksimal 25 meter, fungsi pembantu jarak equirectangular, deret Taylor, math.sqrt, dan validasi lokasi datang/pulang
  assert.match(rulesText, /data\.radiusMeter >= 15/);
  assert.match(rulesText, /loc\.akurasiMeter <= 25/);
  assert.match(rulesText, /function degToRad\(deg\)/);
  assert.match(rulesText, /function cosTaylor\(rad\)/);
  assert.match(rulesText, /function equirectangularDistanceMeters\(/);
  assert.match(rulesText, /math\.sqrt\(/);
  assert.match(rulesText, /function isValidAbsensiLokasi\(loc\)/);
  assert.match(rulesText, /function isWithinSchoolRadius\(loc\)/);
  assert.match(rulesText, /function absensiUnchangedExceptPulang\(preData, postData\)/);

  // Blueprint dan security_spec mencantumkan lokasiDatang, lokasiPulang, akurasi maksimal 25, dan batas minimal radius 15
  assert.match(blueprintText, /"lokasiDatang"/);
  assert.match(blueprintText, /"lokasiPulang"/);
  assert.match(blueprintText, /"minimum": 15/);
  assert.match(blueprintText, /"maximum": 25/);
  assert.match(specText, /lokasiDatang/);
  assert.match(specText, /lokasiPulang/);
  assert.match(specText, /0\.\.25/);
  assert.match(specText, /<= 25/);
  assert.match(specText, /15\.\.500/);
  assert.match(specText, /equirectangular/i);
});

test('Pengambilan GPS watchPosition & guard ceklok Absen Datang/Pulang: 8 skenario lengkap dengan clearWatch dan tanpa tulis jika gagal', async () => {
  const schoolLat = -8.583069;
  const schoolLng = 116.116543;
  const schoolLocation = { lat: schoolLat, lng: schoolLng, radiusMeter: 15 };

  const createMockGeo = (
    script: (
      onSuccess: Parameters<GeolocationLike['watchPosition']>[0],
      onError: NonNullable<Parameters<GeolocationLike['watchPosition']>[1]>,
    ) => void,
  ) => {
    const state = {
      watchIds: [] as number[],
      clearedIds: [] as number[],
      receivedOptions: [] as Array<
        Parameters<GeolocationLike['watchPosition']>[2]
      >,
    };
    let nextId = 100;

    const geolocation: GeolocationLike = {
      watchPosition: (onSuccess, onError, opts) => {
        const id = ++nextId;
        state.watchIds.push(id);
        state.receivedOptions.push(opts);
        script(onSuccess, onError ?? (() => {}));
        return id;
      },
      clearWatch: (id) => {
        state.clearedIds.push(id);
      },
    };

    return { geolocation, state };
  };

  // Skenario 1: GPS awal 85 m diabaikan, lalu membaik menjadi 12 m -> diterima dengan akurasi 12 m & clearWatch dipanggil
  {
    const { geolocation, state } = createMockGeo((onSuccess) => {
      onSuccess({
        coords: { latitude: schoolLat, longitude: schoolLng, accuracy: 85 },
      });
      setTimeout(() => {
        onSuccess({
          coords: {
            latitude: schoolLat + 0.00009,
            longitude: schoolLng,
            accuracy: 12,
          },
        });
      }, 10);
    });

    const reading = await sampleGpsPositionWithWatch({
      geolocation,
      timeoutMs: 200,
      settleMs: 20,
    });
    assert.deepEqual(reading, {
      lat: schoolLat + 0.00009,
      lng: schoolLng,
      akurasiMeter: 12,
    });
    assert.deepEqual(state.receivedOptions[0], {
      enableHighAccuracy: true,
      maximumAge: 0,
    });
    assert.deepEqual(state.clearedIds, state.watchIds);
  }

  // Skenario 1b: Memilih pembacaan terbaik (<= 25 m) selama jendela sampling (mis. 21 m -> 9 m)
  {
    const { geolocation, state } = createMockGeo((onSuccess) => {
      onSuccess({
        coords: {
          latitude: schoolLat + 0.0001,
          longitude: schoolLng,
          accuracy: 21,
        },
      });
      setTimeout(() => {
        onSuccess({
          coords: {
            latitude: schoolLat + 0.00005,
            longitude: schoolLng,
            accuracy: 9,
          },
        });
      }, 10);
    });

    const reading = await sampleGpsPositionWithWatch({
      geolocation,
      timeoutMs: 200,
      settleMs: 35,
    });
    assert.equal(reading.akurasiMeter, 9);
    assert.equal(reading.lat, schoolLat + 0.00005);
    assert.deepEqual(state.clearedIds, state.watchIds);
  }

  // Skenario 2: GPS tetap buruk (> 25 m) sampai timeout -> gagal dengan pesan GPS belum cukup akurat & clearWatch dipanggil
  {
    const { geolocation, state } = createMockGeo((onSuccess) => {
      onSuccess({
        coords: { latitude: schoolLat, longitude: schoolLng, accuracy: 85 },
      });
      setTimeout(() => {
        onSuccess({
          coords: { latitude: schoolLat, longitude: schoolLng, accuracy: 32 },
        });
      }, 15);
    });

    let writeCalled = false;
    await assert.rejects(
      async () => {
        const lokasi = await verifyTeacherLocationWithDeps({
          fetchSchoolLocation: async () => schoolLocation,
          sampleGpsOptions: { geolocation, timeoutMs: 60, settleMs: 10 },
        });
        writeCalled = Boolean(lokasi);
      },
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message ===
          'Lokasi belum cukup akurat. Silakan aktifkan GPS dan coba kembali di area terbuka.',
    );
    assert.equal(writeCalled, false);
    assert.deepEqual(state.clearedIds, state.watchIds);
  }

  // Skenario 3: GPS akurat 10 m tetapi jarak ~20 m (> 15 m) -> ditolak & tidak menulis ke Firestore
  {
    const { geolocation, state } = createMockGeo((onSuccess) => {
      onSuccess({
        coords: {
          latitude: schoolLat + 0.00018,
          longitude: schoolLng,
          accuracy: 10,
        },
      });
    });

    let writeCalled = false;
    await assert.rejects(
      async () => {
        await verifyTeacherLocationWithDeps({
          fetchSchoolLocation: async () => schoolLocation,
          sampleGpsOptions: { geolocation, timeoutMs: 100, settleMs: 0 },
        });
        writeCalled = true;
      },
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message ===
          'Anda berada di luar area ceklok. Silakan mendekat ke titik absensi di depan kantor.',
    );
    assert.equal(writeCalled, false);
    assert.deepEqual(state.clearedIds, state.watchIds);
  }

  // Skenario 4: GPS akurat 10 m dan jarak ~12 m (<= 15 m) -> diterima dengan koordinat & akurasi persis
  {
    const targetLat = schoolLat + 0.000108;
    const { geolocation, state } = createMockGeo((onSuccess) => {
      onSuccess({
        coords: {
          latitude: targetLat,
          longitude: schoolLng,
          accuracy: 10,
        },
      });
    });

    const lokasi = await verifyTeacherLocationWithDeps({
      fetchSchoolLocation: async () => schoolLocation,
      sampleGpsOptions: { geolocation, timeoutMs: 100, settleMs: 0 },
    });
    assert.deepEqual(lokasi, {
      lat: targetLat,
      lng: schoolLng,
      akurasiMeter: 10,
    });
    assert.deepEqual(state.clearedIds, state.watchIds);
  }

  // Skenario 5 & 7: Izin lokasi ditolak (code 1) -> gagal dengan pesan izin lokasi & clearWatch tetap dipanggil (termasuk callback sinkron)
  {
    const { geolocation, state } = createMockGeo((_onSuccess, onError) => {
      onError({ code: 1 });
    });

    let writeCalled = false;
    await assert.rejects(
      async () => {
        await verifyTeacherLocationWithDeps({
          fetchSchoolLocation: async () => schoolLocation,
          sampleGpsOptions: { geolocation, timeoutMs: 100, settleMs: 0 },
        });
        writeCalled = true;
      },
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message ===
          'Izin akses lokasi diperlukan untuk melakukan absensi. Silakan aktifkan izin lokasi.',
    );
    assert.equal(writeCalled, false);
    assert.deepEqual(state.clearedIds, state.watchIds);
  }

  // Skenario 6: Lokasi sekolah belum diatur -> ditolak sebelum membaca GPS & tanpa tulis Firestore
  {
    let watchCalled = false;
    const geolocation: GeolocationLike = {
      watchPosition: () => {
        watchCalled = true;
        return 1;
      },
      clearWatch: () => {},
    };

    let writeCalled = false;
    await assert.rejects(
      async () => {
        await verifyTeacherLocationWithDeps({
          fetchSchoolLocation: async () => null,
          sampleGpsOptions: { geolocation, timeoutMs: 100, settleMs: 0 },
        });
        writeCalled = true;
      },
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message ===
          'Lokasi ceklok belum diatur oleh admin. Absensi belum dapat dilakukan.',
    );
    assert.equal(watchCalled, false);
    assert.equal(writeCalled, false);
  }

  // Skenario 7 tambahan: GPS unavailable (code 2) tetap memanggil clearWatch
  {
    const { geolocation, state } = createMockGeo((_onSuccess, onError) => {
      setTimeout(() => onError({ code: 2 }), 5);
    });

    await assert.rejects(
      () =>
        sampleGpsPositionWithWatch({
          geolocation,
          timeoutMs: 100,
          settleMs: 0,
        }),
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message ===
          'Lokasi belum cukup akurat. Silakan aktifkan GPS dan coba kembali di area terbuka.',
    );
    assert.deepEqual(state.clearedIds, state.watchIds);
  }

  // Skenario 8: Alur guard identik untuk Absen Datang & Absen Pulang (tidak menulis saat gagal, menulis data persis saat lolos)
  {
    const runGuardedAbsen = async (
      action: 'datang' | 'pulang',
      geo: GeolocationLike,
      writer: (payload: Record<string, unknown>) => void,
    ) => {
      const verifiedLokasi = await verifyTeacherLocationWithDeps({
        fetchSchoolLocation: async () => schoolLocation,
        sampleGpsOptions: { geolocation: geo, timeoutMs: 80, settleMs: 0 },
      });
      if (action === 'datang') {
        writer({ lokasiDatang: verifiedLokasi });
      } else {
        writer({ lokasiPulang: verifiedLokasi });
      }
    };

    // Gagal -> 0 write untuk Datang & Pulang
    const badGeo = createMockGeo((onSuccess) => {
      onSuccess({
        coords: { latitude: schoolLat, longitude: schoolLng, accuracy: 40 },
      });
    });
    const badWrites: unknown[] = [];
    for (const action of ['datang', 'pulang'] as const) {
      await assert.rejects(() =>
        runGuardedAbsen(action, badGeo.geolocation, (p) => badWrites.push(p)),
      );
    }
    assert.equal(badWrites.length, 0);
    assert.equal(badGeo.state.clearedIds.length, 2);

    // Lolos -> menyimpan lokasiDatang & lokasiPulang identik dari pembacaan tervalidasi
    const validLat = schoolLat + 0.000108;
    const goodGeo = createMockGeo((onSuccess) => {
      onSuccess({
        coords: { latitude: validLat, longitude: schoolLng, accuracy: 12 },
      });
    });
    const goodWrites: Record<string, unknown>[] = [];
    await runGuardedAbsen('datang', goodGeo.geolocation, (p) =>
      goodWrites.push(p),
    );
    await runGuardedAbsen('pulang', goodGeo.geolocation, (p) =>
      goodWrites.push(p),
    );
    assert.deepEqual(goodWrites, [
      { lokasiDatang: { lat: validLat, lng: schoolLng, akurasiMeter: 12 } },
      { lokasiPulang: { lat: validLat, lng: schoolLng, akurasiMeter: 12 } },
    ]);
    assert.equal(goodGeo.state.clearedIds.length, 2);
  }
});

test('Reset dan pengaturan ulang lokasi sekolah oleh Admin Utama: 8 skenario lengkap (termasuk akurasi 21 m, penolakan > 25 m, tanpa geofence lama, dan data lain tetap utuh)', async () => {
  const createMockGeo = (
    script: (
      onSuccess: Parameters<GeolocationLike['watchPosition']>[0],
      onError: NonNullable<Parameters<GeolocationLike['watchPosition']>[1]>,
    ) => void,
  ) => {
    const state = {
      watchIds: [] as number[],
      clearedIds: [] as number[],
      receivedOptions: [] as Array<
        Parameters<GeolocationLike['watchPosition']>[2]
      >,
    };
    let nextId = 300;

    const geolocation: GeolocationLike = {
      watchPosition: (onSuccess, onError, opts) => {
        const id = ++nextId;
        state.watchIds.push(id);
        state.receivedOptions.push(opts);
        script(onSuccess, onError ?? (() => {}));
        return id;
      },
      clearWatch: (id) => {
        state.clearedIds.push(id);
      },
    };

    return { geolocation, state };
  };

  const oldSchoolLat = -8.583069;
  const oldSchoolLng = 116.116543;
  const homeLat = -8.631245; // ~5.4 km dari titik sekolah lama
  const homeLng = 116.152891;
  const officeDoorLat = -8.583112;
  const officeDoorLng = 116.116598;

  // Simulasi state database terpisah: hanya lokasiSekolah yang direset
  const store = {
    lokasiSekolah: {
      lat: oldSchoolLat,
      lng: oldSchoolLng,
      radiusMeter: 15,
    } as { lat: number; lng: number; radiusMeter: number } | null,
    absensi: [{ id: 'guru1_2026-12-10', uid: 'guru1', tanggal: '2026-12-10' }],
    absensiLog: [{ id: 'guru1_2026-12-10_p_1000', absenId: 'guru1_2026-12-10' }],
    users: [{ uid: 'guru1', role: 'guru', status: 'active' }],
  };

  const resetLokasiSekolahOnly = () => {
    store.lokasiSekolah = null;
  };

  // 1 & 2. Reset lokasi sekolah yang tersimpan & pastikan lokasi lama tidak aktif lagi
  resetLokasiSekolahOnly();
  assert.equal(store.lokasiSekolah, null);

  // 7 (saat belum diatur) & 8. Guru ditolak Absen Datang & Absen Pulang saat lokasi belum diatur; data absensi/absensiLog/users utuh
  const dummyTeacherGeo = createMockGeo((onSuccess) => {
    onSuccess({
      coords: { latitude: oldSchoolLat, longitude: oldSchoolLng, accuracy: 8 },
    });
  });
  for (const _action of ['datang', 'pulang'] as const) {
    await assert.rejects(
      () =>
        verifyTeacherLocationWithDeps({
          fetchSchoolLocation: async () => store.lokasiSekolah,
          sampleGpsOptions: {
            geolocation: dummyTeacherGeo.geolocation,
            timeoutMs: 80,
            settleMs: 0,
          },
        }),
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message ===
          'Lokasi ceklok belum diatur oleh admin. Absensi belum dapat dilakukan.',
    );
  }
  assert.equal(dummyTeacherGeo.state.watchIds.length, 0);
  assert.equal(store.absensi.length, 1);
  assert.equal(store.absensiLog.length, 1);
  assert.equal(store.users.length, 1);

  // Uji validasi admin GPS > 25 m ditolak dan memanggil clearWatch
  {
    const poorAdminGeo = createMockGeo((onSuccess) => {
      onSuccess({
        coords: { latitude: homeLat, longitude: homeLng, accuracy: 48 },
      });
      setTimeout(() => {
        onSuccess({
          coords: { latitude: homeLat, longitude: homeLng, accuracy: 26 },
        });
      }, 10);
    });

    await assert.rejects(
      () =>
        captureSchoolGpsPositionWithWatch({
          geolocation: poorAdminGeo.geolocation,
          timeoutMs: 60,
          settleMs: 10,
        }),
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message === POOR_GPS_ACCURACY_WARNING,
    );
    assert.deepEqual(poorAdminGeo.state.clearedIds, poorAdminGeo.state.watchIds);
  }

  // 3 & 4. Admin mengambil GPS saat berada di rumah (jauh dari lokasi sekolah lama) dengan akurasi 21 m -> diterima & disimpan
  {
    const homeAdminGeo = createMockGeo((onSuccess) => {
      onSuccess({
        coords: { latitude: homeLat, longitude: homeLng, accuracy: 75 },
      });
      setTimeout(() => {
        onSuccess({
          coords: { latitude: homeLat, longitude: homeLng, accuracy: 21 },
        });
      }, 10);
    });

    const capturedFromHome = await captureSchoolGpsPositionWithWatch({
      geolocation: homeAdminGeo.geolocation,
      timeoutMs: 200,
      settleMs: 20,
    });
    assert.deepEqual(homeAdminGeo.state.receivedOptions[0], {
      enableHighAccuracy: true,
      maximumAge: 0,
    });
    assert.deepEqual(homeAdminGeo.state.clearedIds, homeAdminGeo.state.watchIds);
    assert.equal(capturedFromHome.accuracyMeter, 21);
    assert.equal(capturedFromHome.lat, homeLat);
    assert.equal(capturedFromHome.lng, homeLng);

    store.lokasiSekolah = {
      lat: capturedFromHome.lat,
      lng: capturedFromHome.lng,
      radiusMeter: 15,
    };
    assert.equal(store.lokasiSekolah.lat, homeLat);
    assert.equal(store.lokasiSekolah.lng, homeLng);
  }

  // 5. Reset lokasi dari rumah tersebut lagi
  resetLokasiSekolahOnly();
  assert.equal(store.lokasiSekolah, null);

  // Verifikasi kembali guru ditolak Absen Datang & Pulang setelah reset kedua
  await assert.rejects(
    () =>
      verifyTeacherLocationWithDeps({
        fetchSchoolLocation: async () => store.lokasiSekolah,
        sampleGpsOptions: {
          geolocation: dummyTeacherGeo.geolocation,
          timeoutMs: 80,
          settleMs: 0,
        },
      }),
    (err: unknown) =>
      err instanceof AbsenLocationCheckError &&
      err.message ===
        'Lokasi ceklok belum diatur oleh admin. Absensi belum dapat dilakukan.',
  );

  // 6. Admin mengatur lokasi baru saat berada di depan pintu kantor (memilih pembacaan terbaik <= 25 m)
  {
    const officeGeo = createMockGeo((onSuccess) => {
      onSuccess({
        coords: {
          latitude: officeDoorLat,
          longitude: officeDoorLng,
          accuracy: 21,
        },
      });
      setTimeout(() => {
        onSuccess({
          coords: {
            latitude: officeDoorLat,
            longitude: officeDoorLng,
            accuracy: 11,
          },
        });
      }, 10);
    });

    const capturedOffice = await captureSchoolGpsPositionWithWatch({
      geolocation: officeGeo.geolocation,
      timeoutMs: 200,
      settleMs: 30,
    });
    assert.equal(capturedOffice.accuracyMeter, 11);
    assert.equal(capturedOffice.lat, officeDoorLat);
    assert.equal(capturedOffice.lng, officeDoorLng);
    assert.deepEqual(officeGeo.state.clearedIds, officeGeo.state.watchIds);

    store.lokasiSekolah = {
      lat: capturedOffice.lat,
      lng: capturedOffice.lng,
      radiusMeter: 15,
    };
    assert.equal(store.lokasiSekolah.lat, officeDoorLat);
    assert.equal(store.lokasiSekolah.lng, officeDoorLng);
  }

  // 8. Data absensi, absensiLog, dan users tetap tidak tersentuh setelah dua kali reset
  assert.deepEqual(store.absensi, [
    { id: 'guru1_2026-12-10', uid: 'guru1', tanggal: '2026-12-10' },
  ]);
  assert.deepEqual(store.absensiLog, [
    { id: 'guru1_2026-12-10_p_1000', absenId: 'guru1_2026-12-10' },
  ]);
  assert.deepEqual(store.users, [
    { uid: 'guru1', role: 'guru', status: 'active' },
  ]);
});

test('Verifikasi server pada resetSchoolLocationWithDeps & klasifikasi error permission-denied/jaringan tanpa sukses palsu', async () => {
  // 1. Klasifikasi error Firestore berdasarkan code maupun message
  assert.equal(
    classifyFirestoreWriteError({ code: 'permission-denied', message: 'Denied' }),
    'permission_denied',
  );
  assert.equal(
    classifyFirestoreWriteError(new Error('Missing or insufficient permissions.')),
    'permission_denied',
  );
  assert.equal(
    classifyFirestoreWriteError(new Error('OFFLINE')),
    'offline',
  );
  assert.equal(
    classifyFirestoreWriteError(new Error('REQUEST_TIMEOUT')),
    'timeout',
  );
  assert.equal(
    classifyFirestoreWriteError(new Error('RESET_NOT_CONFIRMED')),
    'unconfirmed',
  );

  // 2. Pesan error reset jujur saat server menolak delete (aturan server belum diterapkan)
  const permResetMsg = getResetLocationErrorMessage({
    code: 'permission-denied',
    message: 'Missing or insufficient permissions.',
  });
  assert.match(permResetMsg, /permission-denied/i);
  assert.match(permResetMsg, /firestore\.rules/i);
  assert.match(permResetMsg, /Lokasi lama tetap aktif/);

  const offlineResetMsg = getResetLocationErrorMessage(new Error('OFFLINE'));
  assert.match(offlineResetMsg, /offline/i);
  assert.match(offlineResetMsg, /lokasi lama tetap aktif/i);

  const savePermMsg = getSaveLocationErrorMessage(
    { code: 'permission-denied', message: 'Missing or insufficient permissions.' },
    'save_active_gps',
  );
  assert.match(savePermMsg, /permission-denied/i);
  assert.match(savePermMsg, /firestore\.rules/i);

  // 3. Simulasi state server: permission-denied mempertahankan dokumen lama & tidak mengklaim sukses
  const serverState = {
    lokasiSekolah: {
      lat: -8.583069,
      lng: 116.116543,
      radiusMeter: 15,
    } as { lat: number; lng: number; radiusMeter: number } | null,
    absensi: [{ id: 'g1_2026-12-11' }],
    absensiLog: [{ id: 'g1_2026-12-11_p_1' }],
    users: [{ uid: 'g1', role: 'guru', status: 'active' }],
    statusHistory: [{ id: 'h1', targetUid: 'g1' }],
  };

  await assert.rejects(
    () =>
      resetSchoolLocationWithDeps({
        isOnline: true,
        deleteLocationDoc: async () => {
          const err = new Error('Missing or insufficient permissions.');
          (err as Error & { code: string }).code = 'permission-denied';
          throw err;
        },
        verifyServerDeleted: async () => serverState.lokasiSekolah === null,
      }),
    (err: unknown) => classifyFirestoreWriteError(err) === 'permission_denied',
  );
  assert.ok(serverState.lokasiSekolah !== null);

  // 4. Offline & timeout tidak menghapus lokasi maupun mengklaim sukses
  await assert.rejects(
    () =>
      resetSchoolLocationWithDeps({
        isOnline: false,
        deleteLocationDoc: async () => {
          serverState.lokasiSekolah = null;
        },
        verifyServerDeleted: async () => true,
      }),
    (err: unknown) => classifyFirestoreWriteError(err) === 'offline',
  );
  assert.ok(serverState.lokasiSekolah !== null);

  // 5. Jika server tidak mengonfirmasi penghapusan (dokumen masih ada saat getDocFromServer), wajib gagal (RESET_NOT_CONFIRMED)
  await assert.rejects(
    () =>
      resetSchoolLocationWithDeps({
        isOnline: true,
        deleteLocationDoc: async () => {},
        verifyServerDeleted: async () => serverState.lokasiSekolah === null,
      }),
    (err: unknown) => classifyFirestoreWriteError(err) === 'unconfirmed',
  );
  assert.ok(serverState.lokasiSekolah !== null);

  // 6. Reset sukses bila deleteDoc + verifyServerDeleted sama-sama terkonfirmasi di server; reload tetap null; koleksi lain utuh
  await resetSchoolLocationWithDeps({
    isOnline: true,
    deleteLocationDoc: async () => {
      serverState.lokasiSekolah = null;
    },
    verifyServerDeleted: async () => serverState.lokasiSekolah === null,
  });
  assert.equal(serverState.lokasiSekolah, null);
  assert.equal(serverState.absensi.length, 1);
  assert.equal(serverState.absensiLog.length, 1);
  assert.equal(serverState.users.length, 1);
  assert.equal(serverState.statusHistory.length, 1);

  // 7. Simpan lokasi baru dari posisi berbeda menggantikan lokasi lama tanpa perlu reset terlebih dahulu
  serverState.lokasiSekolah = { lat: -8.61, lng: 116.14, radiusMeter: 50 };
  assert.equal(serverState.lokasiSekolah.lat, -8.61);
  serverState.lokasiSekolah = { lat: -8.5832, lng: 116.1167, radiusMeter: 50 };
  assert.equal(serverState.lokasiSekolah.lat, -8.5832);
  assert.equal(serverState.lokasiSekolah.lng, 116.1167);
});

test('Penyesuaian area ceklok tahap awal (radius sementara 50 m, akurasi maks 25 m): 7 skenario lengkap Datang & Pulang', async () => {
  const schoolLat = -8.583069;
  const schoolLng = 116.116543;
  const initialLocation = {
    lat: schoolLat,
    lng: schoolLng,
    radiusMeter: 15,
  };

  // 7. Memperbarui radius menjadi 50 meter tidak mengubah koordinat sekolah yang sudah tersimpan
  const updatedLocation = buildRadiusOnlyUpdateCoordinates(initialLocation, 50);
  assert.deepEqual(updatedLocation, {
    lat: schoolLat,
    lng: schoolLng,
    radiusMeter: 50,
  });
  assert.equal(validateSchoolRadius(updatedLocation.radiusMeter), '');

  const createMockGeo = (lat: number, lng: number, accuracy: number) => {
    const state = { clearedIds: [] as number[], watchIds: [] as number[] };
    let nextId = 500;
    const geolocation: GeolocationLike = {
      watchPosition: (onSuccess) => {
        const id = ++nextId;
        state.watchIds.push(id);
        onSuccess({ coords: { latitude: lat, longitude: lng, accuracy } });
        return id;
      },
      clearWatch: (id) => {
        state.clearedIds.push(id);
      },
    };
    return { geolocation, state };
  };

  const runDatangAndPulang = async (
    lat: number,
    lng: number,
    accuracy: number,
  ) => {
    const mock = createMockGeo(lat, lng, accuracy);
    const datang = await verifyTeacherLocationWithDeps({
      fetchSchoolLocation: async () => updatedLocation,
      sampleGpsOptions: { geolocation: mock.geolocation, timeoutMs: 80, settleMs: 0 },
    });
    const pulang = await verifyTeacherLocationWithDeps({
      fetchSchoolLocation: async () => updatedLocation,
      sampleGpsOptions: { geolocation: mock.geolocation, timeoutMs: 80, settleMs: 0 },
    });
    assert.deepEqual(mock.state.clearedIds, mock.state.watchIds);
    return { datang, pulang };
  };

  // 1. Posisi ~10 meter: diterima untuk Absen Datang dan Absen Pulang
  const lat10m = schoolLat + 0.0000899;
  const dist10 = calculateEquirectangularDistanceMeters(
    lat10m,
    schoolLng,
    schoolLat,
    schoolLng,
  );
  assert.ok(dist10 > 9.5 && dist10 < 10.5, `Harus ~10 m, didapat ${dist10}`);
  const res10 = await runDatangAndPulang(lat10m, schoolLng, 15);
  assert.equal(res10.datang.lat, lat10m);
  assert.equal(res10.pulang.lat, lat10m);

  // 2. Posisi ~30 meter: diterima untuk Absen Datang dan Absen Pulang
  const lat30m = schoolLat + 0.0002697;
  const dist30 = calculateEquirectangularDistanceMeters(
    lat30m,
    schoolLng,
    schoolLat,
    schoolLng,
  );
  assert.ok(dist30 > 29.5 && dist30 < 30.5, `Harus ~30 m, didapat ${dist30}`);
  const res30 = await runDatangAndPulang(lat30m, schoolLng, 15);
  assert.equal(res30.datang.lat, lat30m);
  assert.equal(res30.pulang.lat, lat30m);

  // 3. Posisi batas 50 meter (<= 50 m): diterima untuk Absen Datang dan Absen Pulang
  const lat50m = schoolLat + 0.00044966;
  const dist50 = calculateEquirectangularDistanceMeters(
    lat50m,
    schoolLng,
    schoolLat,
    schoolLng,
  );
  assert.ok(dist50 >= 49.9 && dist50 <= 50.0, `Harus batas 50 m, didapat ${dist50}`);
  const res50 = await runDatangAndPulang(lat50m, schoolLng, 25);
  assert.equal(res50.datang.lat, lat50m);
  assert.equal(res50.pulang.lat, lat50m);

  // 4. Posisi > 50 meter (~55.6 m): ditolak untuk Absen Datang dan Absen Pulang
  const latOver50m = schoolLat + 0.0005;
  const distOver50 = calculateEquirectangularDistanceMeters(
    latOver50m,
    schoolLng,
    schoolLat,
    schoolLng,
  );
  assert.ok(distOver50 > 50, `Harus > 50 m, didapat ${distOver50}`);
  for (const action of ['datang', 'pulang'] as const) {
    const mock = createMockGeo(latOver50m, schoolLng, 10);
    await assert.rejects(
      () =>
        verifyTeacherLocationWithDeps({
          fetchSchoolLocation: async () => updatedLocation,
          sampleGpsOptions: {
            geolocation: mock.geolocation,
            timeoutMs: 80,
            settleMs: 0,
          },
        }),
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message ===
          'Anda berada di luar area ceklok. Silakan mendekat ke titik absensi di depan kantor.',
      `Aksi ${action} pada jarak > 50 m wajib ditolak`,
    );
    assert.deepEqual(mock.state.clearedIds, mock.state.watchIds);
  }

  // 5. Akurasi GPS > 25 meter (26 m) meski di jarak 10 m: ditolak untuk Absen Datang dan Absen Pulang
  for (const action of ['datang', 'pulang'] as const) {
    const mock = createMockGeo(lat10m, schoolLng, 26);
    await assert.rejects(
      () =>
        verifyTeacherLocationWithDeps({
          fetchSchoolLocation: async () => updatedLocation,
          sampleGpsOptions: {
            geolocation: mock.geolocation,
            timeoutMs: 60,
            settleMs: 0,
          },
        }),
      (err: unknown) =>
        err instanceof AbsenLocationCheckError &&
        err.message ===
          'Lokasi belum cukup akurat. Silakan aktifkan GPS dan coba kembali di area terbuka.',
      `Aksi ${action} dengan akurasi > 25 m wajib ditolak`,
    );
    assert.deepEqual(mock.state.clearedIds, mock.state.watchIds);
  }
});





