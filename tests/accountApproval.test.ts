/// <reference types="node" />

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  NAMA_LENGKAP_MAX_LENGTH,
  PRIMARY_ADMIN_EMAIL,
  STATUS_REASON_MAX_LENGTH,
  getActionLabel,
  getStatusLabel,
  isPrimaryAdminEmail,
  mapUserSnapshotData,
  normalizeAccountStatus,
  resolveInitialRoleForUser,
  resolveInitialStatusForUser,
  resolveNextStatusForAdminAction,
  validateNamaLengkap,
  validateRejectionReason,
} from '../src/services/accountStatusHelpers.ts';

test('normalizeAccountStatus mendukung status baru dan data lama', () => {
  assert.equal(normalizeAccountStatus('pending'), 'pending');
  assert.equal(normalizeAccountStatus('active'), 'active');
  assert.equal(normalizeAccountStatus('rejected'), 'rejected');
  assert.equal(normalizeAccountStatus('blocked'), 'blocked');

  // Kompatibilitas data lama
  assert.equal(normalizeAccountStatus('menunggu'), 'pending');
  assert.equal(normalizeAccountStatus('aktif'), 'active');
  assert.equal(normalizeAccountStatus('nonaktif'), 'blocked');

  // Fallback aman untuk nilai tak dikenal
  assert.equal(normalizeAccountStatus('unknown'), 'pending');
  assert.equal(normalizeAccountStatus(undefined), 'pending');
});

test('mapUserSnapshotData mempertahankan rawStatus lama dan memetakan status kanonik', () => {
  const legacyPending = mapUserSnapshotData('uid-1', {
    uid: 'uid-1',
    namaLengkap: 'Ahmad Fauzi, S.Pd.',
    email: 'ahmad@example.com',
    role: 'guru',
    status: 'menunggu',
  });
  assert.equal(legacyPending.status, 'pending');
  assert.equal(legacyPending.rawStatus, 'menunggu');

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
  assert.ok(blueprint.firestore['/admins/{adminId}']);

  // Catch-all default deny
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);

  // Admin utama wajib email_verified == true
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /mabiharululummaarif321@gmail\.com/);

  // Isolasi PII: list hanya untuk admin utama
  assert.match(rulesText, /allow list:\s*if isPrimaryAdmin\(\);/);

  // Guru hanya boleh update ketika existing().status == 'rejected' -> 'pending' (anti-bypass blocked)
  assert.match(rulesText, /existing\(\)\.status == 'rejected'/);
  assert.match(rulesText, /incoming\(\)\.status == 'pending'/);

  // Penolakan oleh admin wajib alasan >= 3 karakter
  assert.match(
    rulesText,
    /incoming\(\)\.status != 'rejected' \|\| incoming\(\)\.statusReason\.size\(\) >= 3/,
  );

  // Atomicity getAfter pada kedua koleksi + statusHistory immutable
  assert.match(rulesText, /hasMatchingAuditLog\(/);
  assert.match(rulesText, /getAfter\(/);
  assert.match(rulesText, /match \/statusHistory\/\{historyId\}/);
  assert.match(rulesText, /allow update, delete: if false;/);
  assert.match(rulesText, /match \/admins\/\{adminId\}\s*\{\s*allow read, write: if false;/);
});
