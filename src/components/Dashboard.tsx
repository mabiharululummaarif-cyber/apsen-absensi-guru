interface DashboardProps {
  nama: string;
  onLogout: () => void;
}

export default function Dashboard({ nama, onLogout }: DashboardProps) {
  return (
    <main className="min-h-dvh w-full bg-[#F8F5F5] flex items-center justify-center px-4 py-8 sm:px-6">
      <section
        aria-labelledby="dashboard-greeting"
        className="w-full max-w-[400px] bg-white rounded-2xl border border-[#EAE0E1] shadow-[0_14px_40px_-16px_rgba(107,23,33,0.12)] overflow-hidden"
      >
        <div className="h-1.5 w-full bg-[#7A1C24]" aria-hidden="true" />

        <div className="px-6 py-9 sm:px-8 sm:py-10 text-center">
          <h1
            id="dashboard-greeting"
            className="font-[family-name:var(--font-display)] text-2xl sm:text-[26px] font-bold tracking-tight text-[#1F1718] leading-snug"
          >
            Halo, {nama} 👋
          </h1>

          <div className="mt-7">
            <button
              type="button"
              onClick={onLogout}
              className="w-full h-11 rounded-xl bg-[#7A1C24] hover:bg-[#64151C] active:bg-[#521016] text-white text-[15px] font-semibold tracking-wide transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#7A1C24]"
            >
              Keluar
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
