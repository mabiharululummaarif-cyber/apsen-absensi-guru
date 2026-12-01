import { useState } from 'react';
import { AlertCircle, Loader2, ShieldCheck } from 'lucide-react';

interface DashboardProps {
  nama: string;
  isAdmin?: boolean;
  onLogout: () => Promise<void>;
}

export default function Dashboard({
  nama,
  isAdmin = false,
  onLogout,
}: DashboardProps) {
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const handleLogoutClick = async () => {
    if (isLoggingOut) return;
    setLogoutError('');
    setIsLoggingOut(true);

    try {
      await onLogout();
    } catch {
      setLogoutError('Terjadi kendala saat keluar. Coba lagi ya.');
      setIsLoggingOut(false);
    }
  };

  return (
    <main className="min-h-dvh w-full bg-bg-page flex items-center justify-center px-4 py-8 sm:px-6">
      <section
        aria-labelledby="dashboard-greeting"
        className="w-full max-w-[420px] bg-bg-surface rounded-[28px] border-2 border-border-card px-6 py-9 sm:px-8 sm:py-10 text-center shadow-[0_14px_34px_-18px_rgba(11,42,91,0.16)]"
      >
        {isAdmin && (
          <div className="mb-3 flex justify-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-mint text-on-mint text-xs font-extrabold tracking-wide">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Admin Utama</span>
            </span>
          </div>
        )}

        <h1
          id="dashboard-greeting"
          className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-heading leading-snug"
        >
          Halo, {nama} 👋
        </h1>

        {logoutError && (
          <p
            role="alert"
            className="mt-4 flex items-center justify-center gap-2 rounded-2xl border-2 border-error-border bg-error-bg px-3.5 py-2.5 text-[15px] font-semibold text-error"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{logoutError}</span>
          </p>
        )}

        <div className="mt-7">
          <button
            type="button"
            disabled={isLoggingOut}
            onClick={handleLogoutClick}
            className="w-full h-[52px] rounded-full bg-bg-page hover:bg-border-card/50 border-2 border-border-input text-heading text-base font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {isLoggingOut && (
              <Loader2 className="w-5 h-5 animate-spin motion-safe-spin" aria-hidden="true" />
            )}
            <span>{isLoggingOut ? 'Keluar...' : 'Keluar'}</span>
          </button>
        </div>
      </section>
    </main>
  );
}
