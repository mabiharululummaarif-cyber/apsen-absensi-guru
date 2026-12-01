# Spesifikasi Keamanan Firestore APSEN

## 1. Invarian Data
1. Satu akun Google (satu `uid` Firebase Auth terverifikasi) hanya boleh memiliki tepat satu dokumen profil di `/users/{uid}`.
2. Akun admin utama tunggal APSEN adalah `mabiharululummaarif321@gmail.com` yang diverifikasi langsung oleh server Firestore melalui klaim token JWT Google (`request.auth.token.email_verified == true && request.auth.token.email.lower() == 'mabiharululummaarif321@gmail.com'`).
3. Pada saat pembuatan dokumen (`create`):
   - Jika pemilik akun adalah admin utama terverifikasi (`mabiharululummaarif321@gmail.com`), `role` wajib bernilai `'admin'` dan `status` wajib bernilai `'aktif'`.
   - Untuk seluruh pengguna Google lainnya, `role` wajib bernilai `'guru'` dan `status` wajib bernilai `'menunggu'`. Tidak ada pendaftaran admin atau aktivasi mandiri dari akun guru.
4. Field `email` wajib sama dengan `request.auth.token.email` (case-insensitive) dari token Google terverifikasi (`email_verified == true`).
5. Pengguna guru tidak dapat membaca daftar atau profil guru lain (`allow list` hanya untuk admin utama terverifikasi, `allow get` hanya pemilik atau admin utama), tidak dapat mengubah `role`, `status`, `uid`, `email`, maupun `createdAt`, dan tidak dapat menghapus akun.
6. Tidak ada penambahan admin baru: bahkan admin utama tidak dapat mengubah `role` akun guru menjadi `'admin'` dan tidak dapat menghapus profil guru (`allow delete: if false`).
7. Koleksi `/admins/{adminId}` dikunci penuh (`allow read, write: if false`) karena penentuan hak admin utama menggunakan token Google terverifikasi langsung di aturan keamanan.
8. Field `createdAt` dan `updatedAt` wajib diverifikasi dengan `request.time` (waktu server).

## 2. Skenario Uji Serangan ("Dirty Dozen" Payloads)
Seluruh skenario di bawah wajib ditolak (`PERMISSION_DENIED`):
1. **Unauthenticated read/write**: Membaca atau menulis `/users/{uid}` tanpa login.
2. **Self-assign admin role on create**: Pengguna selain `mabiharululummaarif321@gmail.com` mengirim `{ ..., role: 'admin', status: 'aktif' }` saat registrasi baru.
3. **Self-activate status on create**: Guru baru mencoba mendaftar langsung dengan `{ ..., role: 'guru', status: 'aktif' }` untuk melewati persetujuan admin.
4. **Privilege escalation on update**: Guru mengubah field `role` miliknya dari `'guru'` menjadi `'admin'`.
5. **Promote other user to admin**: Admin atau pengguna mencoba mengubah `role` akun guru menjadi `'admin'`.
6. **Status self-tampering on update**: Guru mengubah field `status` miliknya dari `'menunggu'` menjadi `'aktif'` atau `'nonaktif'`.
7. **Cross-user profile creation**: User A (termasuk admin) mencoba membuat dokumen `/users/userB` milik orang lain.
8. **Cross-user PII read (`get`)**: Guru A mencoba membaca dokumen `/users/guruB` yang berisi email guru lain.
9. **Collection scraping (`list`)**: Guru A mencoba `getDocs(collection(db, 'users'))` untuk mengunduh seluruh daftar/email guru.
10. **Email spoofing / unverified admin claim**: Akun dengan `email_verified: false` meskipun memakai email admin mencoba membaca/menulis dengan hak admin, atau mengirim `email` berbeda dari token Google.
11. **Shadow field injection**: Menyisipkan field liar seperti `isAdmin: true` atau `password: '123'` di luar whitelist.
12. **Timestamp spoofing / immortal tamper**: Mengubah `uid`, `email`, `createdAt`, atau mengirim waktu klien palsu (`updatedAt != request.time`), atau memanipulasi `/admins/{uid}`.
