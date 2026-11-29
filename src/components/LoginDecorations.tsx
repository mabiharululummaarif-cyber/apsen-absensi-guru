export function SkyBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Gradasi langit cerah dan lengkungan lembut */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#D6ECFF_0%,#EEF6FF_48%,#D8ECFF_100%)]" />
      <svg
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full opacity-55"
      >
        <path
          d="M-120 260C220 140 520 340 880 210C1180 100 1340 170 1560 90V0H-120V260Z"
          fill="#CBE4FF"
        />
        <path
          d="M-80 900C260 760 520 820 860 730C1180 645 1350 720 1540 620V900H-80Z"
          fill="#CBE4FF"
        />
      </svg>

      {/* Awan putih kiri atas */}
      <svg
        viewBox="0 0 220 90"
        fill="none"
        className="absolute top-6 left-4 sm:top-10 sm:left-14 w-36 sm:w-52 opacity-90"
      >
        <path
          d="M36 74H184C199.464 74 212 61.464 212 46C212 31.693 201.269 19.895 187.41 18.208C181.202 7.33 169.498 0 156.08 0C143.93 0 133.175 6.004 126.647 15.206C121.481 11.908 115.34 10 108.75 10C90.663 10 76 24.663 76 42.75C76 43.775 76.047 44.789 76.139 45.79C73.176 44.636 69.952 44 66.58 44C51.901 44 40 55.901 40 70.58C40 71.74 40.075 72.882 40.218 74H36Z"
          fill="#FFFFFF"
        />
      </svg>

      {/* Awan putih kanan atas */}
      <svg
        viewBox="0 0 220 90"
        fill="none"
        className="hidden sm:block absolute top-14 right-8 md:right-20 w-44 md:w-56 opacity-90"
      >
        <path
          d="M28 76H190C204.359 76 216 64.359 216 50C216 36.735 206.065 25.788 193.229 24.198C186.809 11.615 173.733 3 158.64 3C144.34 3 131.832 10.742 125.118 22.275C120.068 19.546 114.287 18 108.14 18C88.733 18 73 33.733 73 53.14C73 53.77 73.017 54.396 73.05 55.017C69.92 53.719 66.491 53 62.89 53C48.591 53 37 64.591 37 78.89"
          fill="#FFFFFF"
        />
      </svg>

      {/* Dedaunan hijau pojok kiri atas */}
      <svg
        viewBox="0 0 180 150"
        fill="none"
        className="absolute -top-3 -left-4 w-28 sm:w-40"
      >
        <path d="M0 0C36 8 64 26 84 56C44 58 14 40 0 0Z" fill="#70C73E" />
        <path d="M22 0C62 12 88 38 98 76C62 68 36 42 22 0Z" fill="#88D64D" />
        <path d="M0 32C34 38 58 60 66 96C32 90 10 68 0 32Z" fill="#5AB331" />
        <path d="M68 0C106 8 134 26 150 56C112 58 84 36 68 0Z" fill="#9AE05E" />
      </svg>
    </div>
  );
}

export function FloatingBookIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 84 74"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <g transform="rotate(-14 42 37)">
        <rect x="8" y="16" width="68" height="44" rx="8" fill="#1E5BD8" />
        <path
          d="M12 14C24 10 35 12 42 18C49 12 60 10 72 14V52C60 48 49 50 42 56C35 50 24 48 12 52V14Z"
          fill="#FFFFFF"
          stroke="#93C5FD"
          strokeWidth="2.5"
        />
        <line x1="42" y1="18" x2="42" y2="56" stroke="#93C5FD" strokeWidth="2.5" />
        <line x1="19" y1="24" x2="34" y2="23" stroke="#60A5FA" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="19" y1="32" x2="34" y2="31" stroke="#BFDBFE" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="19" y1="40" x2="32" y2="39" stroke="#BFDBFE" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="50" y1="23" x2="65" y2="24" stroke="#60A5FA" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="50" y1="31" x2="65" y2="32" stroke="#BFDBFE" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="50" y1="39" x2="62" y2="40" stroke="#BFDBFE" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function FloatingChecklistIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 84 84"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <g transform="rotate(14 42 42)">
        <rect x="14" y="16" width="56" height="54" rx="12" fill="#FFFFFF" stroke="#1E5BD8" strokeWidth="3.5" />
        <path d="M14 28C14 21.373 19.373 16 26 16H58C64.627 16 70 21.373 70 28V31H14V28Z" fill="#1E5BD8" />
        <rect x="24" y="10" width="6" height="12" rx="3" fill="#0B2A5B" />
        <rect x="39" y="10" width="6" height="12" rx="3" fill="#0B2A5B" />
        <rect x="54" y="10" width="6" height="12" rx="3" fill="#0B2A5B" />
        <line x1="24" y1="42" x2="46" y2="42" stroke="#BFDBFE" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="24" y1="53" x2="40" y2="53" stroke="#BFDBFE" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M47 51L53 57L64 44" stroke="#12935A" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function GoldBurst({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 34 34"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 12L17 4" stroke="#FFC83D" strokeWidth="4" strokeLinecap="round" />
      <path d="M8 19L24 15" stroke="#FFC83D" strokeWidth="4" strokeLinecap="round" />
      <path d="M7 27L20 27" stroke="#FFC83D" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function BottomMadrasahScene({ hidden = false }: { hidden?: boolean }) {
  if (hidden) return null;

  return (
    <div
      className="pointer-events-none select-none w-full overflow-hidden [@media(max-height:540px)]:hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 960 215"
        fill="none"
        preserveAspectRatio="xMidYMax meet"
        className="w-full max-w-[920px] mx-auto h-[72px] min-[400px]:h-[84px] sm:h-[130px] md:h-[165px] lg:h-[185px] block"
      >
        {/* Semak & pepohonan kiri-kanan */}
        <circle cx="52" cy="140" r="46" fill="#7AD147" />
        <circle cx="96" cy="158" r="34" fill="#5DB632" />
        <circle cx="32" cy="182" r="38" fill="#4BA126" />
        <circle cx="908" cy="140" r="46" fill="#7AD147" />
        <circle cx="864" cy="158" r="34" fill="#5DB632" />
        <circle cx="928" cy="182" r="38" fill="#4BA126" />

        {/* Gedung Madrasah di tengah */}
        <g>
          {/* Tiang & Bendera Merah Putih */}
          <rect x="478" y="18" width="4" height="58" rx="2" fill="#94A3B8" />
          <path d="M482 22H522C520 27 522 31 522 33H482V22Z" fill="#EF4444" />
          <path d="M482 33H522C520 38 522 42 522 44H482V33Z" fill="#FFFFFF" />

          {/* Sayap Kiri & Kanan */}
          <rect x="275" y="112" width="130" height="86" fill="#B7F0D4" />
          <rect x="555" y="112" width="130" height="86" fill="#B7F0D4" />
          <path d="M265 114L335 76H415V114H265Z" fill="#12935A" />
          <path d="M545 114V76H625L695 114H545Z" fill="#12935A" />

          {/* Jendela Sayap */}
          <rect x="298" y="132" width="28" height="36" rx="4" fill="#1E5BD8" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="344" y="132" width="28" height="36" rx="4" fill="#1E5BD8" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="588" y="132" width="28" height="36" rx="4" fill="#1E5BD8" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="634" y="132" width="28" height="36" rx="4" fill="#1E5BD8" stroke="#FFFFFF" strokeWidth="3" />

          {/* Bagian Tengah Madrasah */}
          <rect x="405" y="96" width="150" height="104" fill="#DCFCE7" />
          <path d="M394 98L480 56L566 98H394Z" fill="#0B6B42" />
          <path d="M412 98L480 65L548 98H412Z" fill="#12935A" />
          <circle cx="480" cy="84" r="7" fill="#FFC83D" />

          {/* Pintu Utama & Pilar */}
          <path d="M448 198V134C448 117 512 117 512 134V198H448Z" fill="#12935A" />
          <rect x="462" y="142" width="36" height="56" rx="4" fill="#0B2A5B" />
          <line x1="480" y1="142" x2="480" y2="198" stroke="#93C5FD" strokeWidth="2.5" />
          <rect x="430" y="196" width="100" height="8" rx="3" fill="#E2E8F0" />
          <rect x="420" y="204" width="120" height="10" rx="3" fill="#CBD5E1" />
        </g>

        {/* Rumput depan */}
        <ellipse cx="305" cy="206" rx="52" ry="18" fill="#86D957" />
        <ellipse cx="655" cy="206" rx="52" ry="18" fill="#86D957" />

        {/* Ilustrasi Bapak Guru (kiri) */}
        <g transform="translate(88 46)">
          <circle cx="74" cy="48" r="34" fill="#FFFFFF" />
          <path d="M30 174C32 126 50 104 74 104C98 104 116 126 118 174H30Z" fill="#C69C6D" stroke="#FFFFFF" strokeWidth="4" />
          <path d="M62 105L74 128L86 105H62Z" fill="#A67C52" />
          <circle cx="122" cy="116" r="11" fill="#FAD4B8" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="118" y="98" width="7" height="15" rx="3.5" fill="#FAD4B8" />
          <rect x="64" y="122" width="36" height="46" rx="5" fill="#12935A" stroke="#FFFFFF" strokeWidth="3" />
          <circle cx="74" cy="56" r="28" fill="#FAD4B8" />
          <path d="M46 46C48 25 60 18 74 18C88 18 100 25 102 46H46Z" fill="#1E293B" />
          <path d="M59 56C61 52 66 52 68 56" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
          <path d="M80 56C82 52 87 52 89 56" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
          <path d="M66 68C70 73 78 73 82 68" stroke="#B91C1C" strokeWidth="3" strokeLinecap="round" />
          <path d="M126 42L138 34" stroke="#FFC83D" strokeWidth="4" strokeLinecap="round" />
          <path d="M130 54L144 52" stroke="#FFC83D" strokeWidth="4" strokeLinecap="round" />
        </g>

        {/* Ilustrasi Ibu Guru (kanan) */}
        <g transform="translate(716 48)">
          <path d="M46 48C46 24 62 14 82 14C102 14 118 24 118 48L126 116H38L46 48Z" fill="#DFB895" stroke="#FFFFFF" strokeWidth="4" />
          <path d="M36 172C38 126 56 106 82 106C108 106 126 126 128 172H36Z" fill="#C69C6D" stroke="#FFFFFF" strokeWidth="4" />
          <circle cx="38" cy="116" r="11" fill="#FAD4B8" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="35" y="98" width="7" height="15" rx="3.5" fill="#FAD4B8" />
          <rect x="64" y="120" width="40" height="50" rx="6" fill="#334155" stroke="#FFFFFF" strokeWidth="3" />
          <circle cx="82" cy="56" r="24" fill="#FAD4B8" />
          <path d="M68 55C70 51 75 51 77 55" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
          <path d="M87 55C89 51 94 51 96 55" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
          <path d="M75 67C79 72 85 72 89 67" stroke="#B91C1C" strokeWidth="3" strokeLinecap="round" />
          <path d="M26 42L14 34" stroke="#FFC83D" strokeWidth="4" strokeLinecap="round" />
          <path d="M22 54L8 52" stroke="#FFC83D" strokeWidth="4" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}
