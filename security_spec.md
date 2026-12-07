# Spesifikasi Keamanan Firestore APSEN (Tahap 1: Pendaftaran & Persetujuan Akun Guru)

## 1. Invarian Data & Keamanan
1. **Identitas Tunggal Berbasis UID**: Satu akun Google (`uid` Firebase Authentication dengan `email_verified == true`) hanya boleh memiliki tepat satu dokumen di `/users/{uid}`. Pendaftaran ganda pada UID yang sama selalu ditolak karena `create` tidak dapat menimpa dokumen yang sudah ada.
2. **Admin Utama Tunggal**: Akun admin utama tunggal APSEN adalah `mabiharululummaarif321@gmail.com`, diverifikasi langsung oleh Firestore Security Rules melalui klaim JWT (`request.auth.token.email_verified == true && request.auth.token.email.lower() == 'mabiharululummaarif321@gmail.com'`).
3. **Registrasi Guru Baru (`create`)**:
   - Pengguna selain admin utama wajib menetapkan `role: 'guru'`, `status: 'pending'`, `uid == request.auth.uid`, `email == request.auth.token.email`, serta `createdAt == request.time`, `updatedAt == request.time`, `statusUpdatedAt == request.time`.
   - Tidak diperbolehkan mengisi `statusReason`, `reviewedByUid`, atau `reviewedByEmail` saat registrasi baru.
   - Wajib disertai penulisan dokumen audit baru di `/statusHistory/{lastHistoryId}` (`actionType: 'register'`, `previousStatus: 'none'`, `newStatus: 'pending'`) dalam `writeBatch` yang sama (`getAfter`).
4. **Anti-Bypass Akun & Kontrol Update Guru**:
   - Guru dilarang mengubah `uid`, `email`, `role`, `createdAt`, `reviewedByUid`, maupun `reviewedByEmail`.
   - Guru berstatus `'pending'` (maupun status lama `'menunggu'`) **tidak boleh** mengubah nama (`namaLengkap`), status, maupun field apa pun pada dokumen akunnya sendiri di Firestore.
   - Guru berstatus `'rejected'` **hanya** dapat memperbarui dokumennya sendiri ketika status barunya wajib `'pending'`, serta hanya dapat mengubah `['namaLengkap', 'status', 'statusReason', 'lastHistoryId', 'statusUpdatedAt', 'updatedAt']` dengan `statusReason == ''` dan disertai entri `/statusHistory/{lastHistoryId}` (`actionType: 'resubmit'`) secara atomik.
   - Guru berstatus `'active'`, `'aktif'`, `'blocked'`, atau `'nonaktif'` **tidak dapat** mengubah nama, status, data sensitif, ataupun field lain pada akunnya sendiri.
5. **Aksi Admin Utama & Kompatibilitas Data Lama**:
   - Admin utama dapat memproses akun berstatus lama (`'menunggu'`, `'aktif'`, `'nonaktif'`) maupun baru (`'pending'`, `'active'`, `'rejected'`, `'blocked'`) menjadi `'active'`, `'rejected'`, atau `'blocked'`.
   - Admin tidak dapat mengangkat guru menjadi `'admin'`.
   - Admin utama dapat menghapus permanen akun guru (`/users/{userId}` selain milik sendiri dan hanya `role == 'guru'`) beserta riwayat `/statusHistory/{historyId}` guru tersebut (`targetUid != request.auth.uid`). Akun admin tidak dapat dihapus oleh siapa pun melalui rules ini.
   - Penolakan (`status == 'rejected'`) wajib menyertakan `statusReason` dan `history.reason` minimal 3 karakter.
   - Setiap perubahan status oleh admin wajib mencatat `reviewedByUid`, `reviewedByEmail`, `statusUpdatedAt`, `updatedAt`, dan dokumen audit `/statusHistory/{lastHistoryId}` secara atomik.
6. **Isolasi PII & Riwayat Audit**:
   - Guru terverifikasi hanya dapat membaca (`get`) dan mencari (`list`) dokumen `/users` miliknya sendiri (berdasarkan document ID `uid`, field `uid == request.auth.uid`, atau `email == request.auth.token.email` untuk kompatibilitas dokumen lama); `list` seluruh `/users` tanpa filter pemilik dan seluruh akses baca (`get`, `list`) ke `/statusHistory` hanya diizinkan bagi admin utama terverifikasi.
   - Koleksi `/statusHistory/{historyId}` tidak dapat diubah (`allow update: if false;`), setiap `create` di `/statusHistory` wajib terhubung atomik (`getAfter`) dengan pembaruan `lastHistoryId` pada `/users/{targetUid}`, dan `delete` di `/statusHistory` hanya diizinkan bagi admin utama terhadap riwayat milik guru (`targetUid != request.auth.uid`).
7. **Koleksi `/admins/{adminId}`**: Tetap dikunci penuh (`allow read, write: if false`).
8. **Absen Datang & Absen Pulang Harian (`/absensi/{absenId}`)**:
   - Wajib terautentikasi dengan `email_verified == true`.
   - `create` hanya diizinkan bila dokumen `users/{request.auth.uid}` ada dan memiliki `role == 'guru'` serta `status == 'active'` persis.
   - ID dokumen wajib `{uid}_{tanggal}`, `uid == request.auth.uid`, `tanggal` cocok dengan tanggal WITA (`request.time + 8 jam`), `waktuDatang == request.time`, `namaLengkap` & `email` cocok dengan dokumen `users/{uid}`, dan hanya memuat 5 field (`uid`, `namaLengkap`, `email`, `tanggal`, `waktuDatang`).
   - `get` diizinkan bagi admin utama terverifikasi (`isPrimaryAdmin()`), atau bagi pengguna terverifikasi (`email_verified == true`) hanya jika `absenId` valid dan cocok dengan pola `{request.auth.uid}_{YYYY-MM-DD}` tanpa membaca `resource.data`, sehingga pengecekan dokumen absensi hari ini yang belum ada tetap berjalan tanpa error.
   - `list` diizinkan bagi admin utama terverifikasi (`isPrimaryAdmin()`) untuk rekap harian (`where('tanggal', '==', ...)`), atau bagi pengguna terverifikasi (`email_verified == true`) hanya untuk dokumen milik sendiri (`resource.data.uid == request.auth.uid`).
   - `update` guru hanya diizinkan sekali untuk mencatat **Absen Pulang** (`waktuPulang`) bila seluruh syarat berikut terpenuhi:
     - pengguna terverifikasi (`email_verified == true`), `absenId` valid berawalan `request.auth.uid + '_'`, dan `existing().uid == request.auth.uid`;
     - dokumen `users/{request.auth.uid}` ada dengan `role == 'guru'` dan `status == 'active'` persis;
     - `waktuPulang` belum ada pada dokumen lama (`!('waktuPulang' in existing())`);
     - field yang berubah hanya `['waktuPulang']` (`diff(existing()).affectedKeys().hasOnly(['waktuPulang'])`);
     - `waktuPulang == request.time` (wajib `serverTimestamp()`);
     - `existing().tanggal` sama dengan tanggal WITA hari ini (`formatWitaDate(request.time + 8 jam)`) dan `request.time >= existing().waktuDatang`;
     - seluruh key dokumen akhir hanya boleh `['uid', 'namaLengkap', 'email', 'tanggal', 'waktuDatang', 'waktuPulang']`.
   - `update` admin utama hanya diizinkan untuk **hapus jam pulang** (`waktuPulang` sudah ada sebelumnya, hanya menghapus field `waktuPulang`, seluruh field lain tidak berubah sesuai `isValidAbsensi`), dan wajib terikat atomik (`existsAfter` & `getAfter`) dengan dokumen `/absensiLog/{absenId}_p_{waktuPulang.toMillis()}` berjenis `'hapus_jam_pulang'`. Admin tetap tidak dapat membuat dokumen absensi (`create`) atau mengisi jam apa pun.
   - `delete` pada `/absensi` ditolak bagi guru; hanya diizinkan bagi admin utama secara atomik (`existsAfter` & `getAfter`) bersama dokumen `/absensiLog/{absenId}_d_{waktuDatang.toMillis()}` berjenis `'hapus_absen'`.
9. **Riwayat Koreksi Absensi (`/absensiLog/{logId}`)**:
   - `get, list` hanya diizinkan bagi admin utama terverifikasi (`isPrimaryAdmin()`).
   - `create` hanya diizinkan bagi admin utama terverifikasi (`isPrimaryAdmin()`), dengan ID deterministik (`{absenId}_p_{waktuPulang.toMillis()}` untuk `'hapus_jam_pulang'` atau `{absenId}_d_{waktuDatang.toMillis()}` untuk `'hapus_absen'`), tepat 12 field wajib (`absenId`, `targetUid`, `targetName`, `targetEmail`, `tanggal`, `jenis`, `waktuDatangAsal`, `waktuPulangAsal`, `alasan`, `dikoreksiOlehUid`, `dikoreksiOlehEmail`, `dikoreksiPada`), `dikoreksiOlehUid == request.auth.uid`, `dikoreksiOlehEmail` cocok dengan token admin, `dikoreksiPada == request.time`, `alasan` 3–500 karakter, data cocok dengan dokumen `/absensi/{absenId}` sebelum koreksi, serta terikat atomik (`!existsAfter` untuk `hapus_absen`; `getAfter` tanpa `waktuPulang` dan field lain identik untuk `hapus_jam_pulang`).
   - `update` dan `delete` ditolak sepenuhnya (`allow update, delete: if false;`), sehingga catatan koreksi permanen dan tidak bisa diubah maupun dihapus oleh siapa pun termasuk admin.

## 2. Skenario Uji Serangan ("Dirty Dozen+")
Seluruh skenario berikut wajib menghasilkan penolakan (`PERMISSION_DENIED`) oleh Firestore Rules:
1. **Unauthenticated access**: Membaca atau menulis `/users/{uid}` atau `/statusHistory/{id}` tanpa autentikasi.
2. **Self-assign admin role on create**: Pengguna non-admin mengirim `role: 'admin', status: 'active'` saat registrasi.
3. **Self-activate status on create**: Pendaftar guru mengirim `role: 'guru', status: 'active'` saat registrasi.
4. **Privilege escalation on update**: Guru mengubah `role` dari `'guru'` ke `'admin'`.
5. **Promote teacher to admin**: Admin atau pengguna mencoba mengubah `role` guru lain menjadi `'admin'`.
6. **Self-edit / self-approve from pending**: Guru berstatus `'pending'` atau `'menunggu'` mencoba mengubah `namaLengkap` atau mengubah `status` menjadi `'active'` secara langsung.
7. **Blocked user bypass via update**: Guru berstatus `'blocked'` atau `'nonaktif'` mencoba mengubah `status` menjadi `'pending'` atau `'active'`.
8. **Blocked user bypass via duplicate create**: Guru berstatus `'blocked'` mencoba membuat ulang dokumen `/users/{uid}` miliknya.
9. **Reject without mandatory reason**: Admin mencoba mengubah status guru ke `'rejected'` dengan `statusReason: ''` atau `reason` kurang dari 3 karakter.
10. **Status tamper without audit log**: Admin atau guru rejected mencoba mengubah `status` di `/users/{uid}` tanpa menyertakan dokumen `/statusHistory/{lastHistoryId}` baru dalam batch yang sama.
11. **Forged audit log without user update**: Pengguna/admin mencoba menulis langsung ke `/statusHistory/{id}` tanpa transaksi atomik pada `/users/{targetUid}`.
12. **Audit log tampering (update / non-admin delete)**: Siapa pun mencoba mengubah (`update`) entri `/statusHistory/{id}`, atau guru non-admin mencoba menghapus `/statusHistory/{id}` atau `/users/{id}` (termasuk akunnya sendiri), atau admin mencoba menghapus dokumen miliknya sendiri.
13. **Cross-user PII read / list scraping**: Guru membaca `/users/{guruLain}` (`get`), `users` (`list`), atau `statusHistory` (`get`/`list`).
14. **Email spoofing, unverified token & shadow fields**: Token `email_verified: false`, email tidak cocok token, field liar (`isAdmin: true`), atau timestamp palsu (`updatedAt != request.time`).
15. **Absen bypass (inactive/pending/blocked/admin, fake time/date, cross-user read, tamper, duplicate clock-out, non-admin delete)**: Guru berstatus selain `'active'` (`pending`, `rejected`, `blocked`, `'aktif'`) atau admin mencoba `create` atau mengisi `waktuPulang` di `/absensi`, pengguna terverifikasi mencoba `get` dengan `absenId` di luar pola `{uid}_{YYYY-MM-DD}` atau milik UID lain, pengguna mengirim `waktuDatang` atau `waktuPulang` bukan `request.time`, memalsukan `tanggal` di luar tanggal WITA `request.time` (termasuk mencoba `update` `waktuPulang` pada dokumen hari kemarin), mengisi ulang `waktuPulang` yang sudah ada, mengubah field `uid`/`namaLengkap`/`email`/`tanggal`/`waktuDatang`, menyisipkan field ekstra, membaca `/absensi` milik guru lain (`get` maupun `list`), atau guru mencoba menghapus dokumen `/absensi`.
16. **Koreksi absen & /absensiLog bypass**: Admin menghapus dokumen `/absensi` atau menghapus `waktuPulang` tanpa batch atomik `/absensiLog` ber-ID deterministik, admin membuat log koreksi dengan `alasan` kosong / `< 3` karakter / field ekstra / ID log tidak deterministik / tanpa perubahan atomik di `/absensi`, guru membaca atau membuat `/absensiLog`, atau siapa pun (termasuk admin) mencoba `update` atau `delete` dokumen `/absensiLog`.
