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
      {/* Dasar gradasi biru muda dan putih yang sangat lembut */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#E6F0FF_0%,#F4F9FF_38%,#EEF6FF_68%,#E1EDFF_100%)]" />

      {/* Pendaran cahaya putih-biru lembut di bagian tengah agar menyatu halus */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_90%_52%_at_50%_46%,rgba(255,255,255,0.88)_0%,rgba(223,237,255,0.42)_58%,transparent_100%)]" />

      {/* Gelombang abstrak dan garis lengkung tipis mengalir halus di bagian tengah */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        fill="none"
      >
        <defs>
          <linearGradient id="apsen-wave-soft-1" x1="0" y1="0" x2="1" y2="0.4">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.18" />
            <stop offset="50%" stopColor="#D4E6FF" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id="apsen-wave-soft-2" x1="1" y1="0" x2="0" y2="0.6">
            <stop offset="0%" stopColor="#C8DFFF" stopOpacity="0.34" />
            <stop offset="52%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#CFE4FF" stopOpacity="0.32" />
          </linearGradient>
          <linearGradient id="apsen-wave-soft-3" x1="0" y1="0.2" x2="1" y2="0.8">
            <stop offset="0%" stopColor="#DCEBFF" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#BFE0FF" stopOpacity="0.36" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="apsen-arc-stroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#1E5BD8" stopOpacity="0.02" />
            <stop offset="30%" stopColor="#1E5BD8" stopOpacity="0.14" />
            <stop offset="70%" stopColor="#5B95F5" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#1E5BD8" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="apsen-arc-white" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.05" />
            <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.05" />
          </linearGradient>
        </defs>

        {/* Lapisan gelombang abstrak utama di area tengah */}
        <path
          d="M0 365 C 260 295, 520 430, 790 365 C 1040 305, 1250 385, 1440 335 L 1440 545 C 1190 595, 920 480, 640 535 C 380 585, 180 510, 0 555 Z"
          fill="url(#apsen-wave-soft-1)"
        />
        <path
          d="M0 430 C 310 495, 590 365, 910 435 C 1150 488, 1310 420, 1440 448 L 1440 620 C 1160 565, 890 660, 560 600 C 300 552, 130 615, 0 585 Z"
          fill="url(#apsen-wave-soft-2)"
        />
        <path
          d="M0 495 C 280 445, 560 545, 860 490 C 1120 442, 1290 510, 1440 480 L 1440 650 C 1200 685, 930 610, 630 648 C 350 684, 150 625, 0 655 Z"
          fill="url(#apsen-wave-soft-3)"
        />

        {/* Garis lengkung tipis bertransparansi rendah mengikuti alur gelombang */}
        <path
          d="M0 374 C 280 308, 540 438, 820 374 C 1060 318, 1265 392, 1440 346"
          stroke="url(#apsen-arc-stroke)"
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M0 442 C 320 502, 600 378, 920 444 C 1160 494, 1320 430, 1440 456"
          stroke="url(#apsen-arc-white)"
          strokeWidth="1.4"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M0 518 C 300 468, 580 566, 890 508 C 1140 462, 1300 524, 1440 496"
          stroke="url(#apsen-arc-stroke)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {/* Titik-titik kecil bertransparansi rendah (proporsional tetap bulat di HP & laptop) */}
      <svg
        className="absolute inset-0 w-full h-full"
        viewBox="0 0 1200 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <circle cx="425" cy="348" r="3" fill="#1E5BD8" fillOpacity="0.14" />
        <circle cx="456" cy="364" r="1.8" fill="#1E5BD8" fillOpacity="0.18" />
        <circle cx="768" cy="342" r="2.6" fill="#1E5BD8" fillOpacity="0.13" />
        <circle cx="792" cy="356" r="1.6" fill="#FFFFFF" fillOpacity="0.7" />
        <circle cx="408" cy="482" r="2.4" fill="#5B95F5" fillOpacity="0.2" />
        <circle cx="436" cy="498" r="3.6" fill="#FFFFFF" fillOpacity="0.65" />
        <circle cx="755" cy="468" r="3.2" fill="#5B95F5" fillOpacity="0.18" />
        <circle cx="784" cy="486" r="2" fill="#1E5BD8" fillOpacity="0.14" />
        <circle cx="598" cy="412" r="2" fill="#1E5BD8" fillOpacity="0.11" />
        <circle cx="624" cy="426" r="3" fill="#FFFFFF" fillOpacity="0.6" />
        <circle cx="250" cy="418" r="2.8" fill="#5B95F5" fillOpacity="0.16" />
        <circle cx="945" cy="410" r="2.8" fill="#1E5BD8" fillOpacity="0.13" />
      </svg>

      {/* Lengkungan lembut penopang ilustrasi gedung di bagian bawah */}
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
