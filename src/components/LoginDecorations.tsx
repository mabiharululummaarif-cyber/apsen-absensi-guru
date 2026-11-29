const ASSET_PATHS = {
  decorations: '/assets/aistudio/Aset_Dekorasi_UI_Edukasi_Ceria_e0465121.png',
  calendar: '/assets/aistudio/Ikon_Kalender_Absensi_Guru_4e713e9c.png',
  books: '/assets/aistudio/Buku_Cerah_dengan_Penanda_Kuning_5495209e.png',
  school: '/assets/aistudio/Ilustrasi_Sekolah_Madrasah_Hijau_Berbendera_Indonesia_c1e72e9f.png',
  teachers: '/assets/aistudio/Guru_Ceria_dengan_Semangat_Mengajar_2d5a29cd.png',
} as const;

export function SkyBackdrop({ hideOrnaments = false }: { hideOrnaments?: boolean }) {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Latar gradasi langit cerah biru-putih */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#DCEEFF_0%,#EEF6FF_48%,#D5EAFF_100%)]" />

      {/* Aset 5: Ornamen awan, daun, dan lengkungan latar */}
      {!hideOrnaments && (
        <img
          src={ASSET_PATHS.decorations}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-70 sm:opacity-85 mix-blend-multiply [@media(max-height:540px)]:hidden"
        />
      )}
    </div>
  );
}

export function CornerCalendarDecoration({ hidden = false }: { hidden?: boolean }) {
  if (hidden) return null;

  return (
    <div
      className="pointer-events-none select-none fixed top-2 right-2 sm:top-5 sm:right-6 z-0 [@media(max-height:540px)]:hidden"
      aria-hidden="true"
    >
      {/* Aset 4: Kalender absensi di sudut halaman */}
      <img
        src={ASSET_PATHS.calendar}
        alt=""
        referrerPolicy="no-referrer"
        className="w-12 min-[400px]:w-14 sm:w-24 lg:w-28 h-auto mix-blend-multiply opacity-90 sm:opacity-95"
      />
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
      <div className="relative max-w-[960px] mx-auto px-2 sm:px-6 flex items-end justify-center">
        {/* Aset 1 (kiri): Ilustrasi guru laki-laki */}
        <div className="w-[62px] min-[400px]:w-[72px] sm:w-[120px] md:w-[155px] lg:w-[180px] aspect-[3/4] overflow-hidden shrink-0 -mr-3 sm:-mr-6 z-10">
          <img
            src={ASSET_PATHS.teachers}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-[200%] max-w-none object-contain object-left mix-blend-multiply"
          />
        </div>

        {/* Aset 3: Buku sebagai dekorasi kecil di bagian bawah */}
        <img
          src={ASSET_PATHS.books}
          alt=""
          referrerPolicy="no-referrer"
          className="hidden sm:block w-16 md:w-20 lg:w-24 h-auto -mr-4 mb-1 z-10 shrink-0 mix-blend-multiply"
        />

        {/* Aset 2: Gedung madrasah sebagai ilustrasi utama latar bagian bawah */}
        <div className="flex-1 max-w-[230px] min-[400px]:max-w-[260px] sm:max-w-[440px] md:max-w-[520px] flex justify-center">
          <img
            src={ASSET_PATHS.school}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-auto max-h-[76px] min-[400px]:max-h-[86px] sm:max-h-[155px] md:max-h-[180px] object-contain object-bottom mix-blend-multiply"
          />
        </div>

        {/* Aset 3 (versi ringkas mobile): Buku kecil di bagian bawah */}
        <img
          src={ASSET_PATHS.books}
          alt=""
          referrerPolicy="no-referrer"
          className="sm:hidden w-10 min-[400px]:w-11 h-auto -ml-2 mb-0.5 z-10 shrink-0 mix-blend-multiply"
        />

        {/* Aset 1 (kanan): Ilustrasi guru perempuan */}
        <div className="w-[62px] min-[400px]:w-[72px] sm:w-[120px] md:w-[155px] lg:w-[180px] aspect-[3/4] overflow-hidden shrink-0 -ml-3 sm:-ml-6 z-10">
          <img
            src={ASSET_PATHS.teachers}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-[200%] max-w-none -translate-x-1/2 object-contain object-left mix-blend-multiply"
          />
        </div>
      </div>
    </div>
  );
}
