const ASSET_PATHS = {
  books: '/assets/aistudio/Buku_Cerah_dengan_Penanda_Kuning_5495209e.png',
  calendar: '/assets/aistudio/Ikon_Kalender_Absensi_Guru_4e713e9c.png',
  school: '/assets/aistudio/Ilustrasi_Sekolah_Madrasah_Hijau_Berbendera_Indonesia_c1e72e9f.png',
  teachers: '/assets/aistudio/Guru_Ceria_dengan_Semangat_Mengajar_2d5a29cd.png',
} as const;

export function SkyBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Latar clean minimal gradasi langit lembut tanpa potongan gambar di tepi */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#E5F0FF_0%,#EEF6FF_52%,#E2EEFF_100%)]" />
      <div className="absolute -bottom-32 left-1/2 -translate-x-1/2 w-[140%] max-w-[1200px] h-64 rounded-[100%] bg-[#DCEBFF]/65" />
    </div>
  );
}

export function BottomEducationScene({ hidden = false }: { hidden?: boolean }) {
  if (hidden) return null;

  return (
    <div
      className="pointer-events-none select-none w-full overflow-hidden [@media(max-height:540px)]:hidden"
      aria-hidden="true"
    >
      <div className="max-w-[960px] mx-auto px-4 sm:px-8 flex items-end justify-center gap-8 lg:gap-14">
        {/* Aksen guru kecil di sisi kiri (hanya pada layar tablet/laptop agar HP tetap bersih) */}
        <div className="hidden md:flex items-end gap-3 shrink-0 pb-1">
          <img
            src={ASSET_PATHS.teachers}
            alt=""
            referrerPolicy="no-referrer"
            className="w-28 lg:w-32 h-auto object-contain mix-blend-multiply opacity-90"
          />
        </div>

        {/* Ilustrasi utama latar bawah: gedung madrasah */}
        <div className="flex justify-center shrink-0">
          <img
            src={ASSET_PATHS.school}
            alt=""
            referrerPolicy="no-referrer"
            className="w-auto max-w-[260px] sm:max-w-[360px] lg:max-w-[420px] h-[68px] min-[400px]:h-[78px] sm:h-[110px] lg:h-[130px] object-contain object-bottom mix-blend-multiply"
          />
        </div>

        {/* Aksen kecil buku dan kalender di sisi kanan (jarak lega dari kartu & gedung) */}
        <div className="hidden md:flex items-end gap-3 shrink-0 pb-1.5">
          <img
            src={ASSET_PATHS.books}
            alt=""
            referrerPolicy="no-referrer"
            className="w-16 lg:w-[72px] h-auto object-contain mix-blend-multiply opacity-90"
          />
          <img
            src={ASSET_PATHS.calendar}
            alt=""
            referrerPolicy="no-referrer"
            className="w-16 lg:w-[72px] h-auto object-contain mix-blend-multiply opacity-90"
          />
        </div>
      </div>
    </div>
  );
}
