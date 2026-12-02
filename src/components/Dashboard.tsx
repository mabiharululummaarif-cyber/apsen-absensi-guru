import { useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CalendarCheck,
  Loader2,
  LogOut,
  Mail,
  UserCheck,
} from 'lucide-react';
import { formatFirestoreDateTime, type UserProfile } from '../services/userProfile';
import { BottomEducationScene, SkyBackdrop } from './LoginDecorations';
import MadrasahLogo from './MadrasahLogo';

interface DashboardProps {
  profile: UserProfile;
  onLogout: () => Promise<void>;
}

export default function Dashboard({ profile, onLogout }: DashboardProps) {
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
    <main className="relative min-h-dvh w-full bg-bg-page overflow-x-hidden flex flex-col justify-between">
      <SkyBackdrop />

      <div className="relative z-10 w-full max-w-[460px] mx-auto px-4 sm:px-0 pt-5 pb-6 flex-1 flex flex-col justify-center">
        <header className="flex flex-col items-center text-center mb-5">
          <MadrasahLogo compact />
          <p className="mt-2 text-[14.5px] font-semibold text-heading tracking-tight">
            MA Biharul Ulum Ma&apos;arif
          </p>
          <span className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-0.5 rounded-lg bg-mint text-on-mint text-[11px] font-extrabold tracking-wider">
            <CalendarCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>APSEN · ABSENSI GURU</span>
          </span>
        </header>

        <section
          aria-labelledby="dashboard-greeting"
          className="bg-bg-surface rounded-[28px] border border-border-card px-6 py-7 sm:px-8 sm:py-8 text-center shadow-[0_4px_10px_-2px_rgba(11,42,91,0.08),0_14px_28px_-6px_rgba(30,91,216,0.16),inset_0_1px_0_rgba(255,255,255,0.95)]"
        >
          <div className="mx-auto w-14 h-14 rounded-2xl bg-mint text-on-mint flex items-center justify-center">
            <UserCheck className="w-7 h-7" aria-hidden="true" />
          </div>

          <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-extrabold text-on-mint">
            <BadgeCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Akun Guru Aktif &amp; Terverifikasi</span>
          </div>

          <h1
            id="dashboard-greeting"
            className="mt-2 text-2xl sm:text-[26px] font-extrabold tracking-tight text-heading leading-snug"
          >
            Halo, {profile.namaLengkap}
          </h1>

          <p className="mt-2 text-sm font-semibold text-text-muted leading-relaxed">
            Pendaftaran akun guru Anda telah disetujui oleh admin utama. Anda kini memiliki akses resmi guru APSEN.
          </p>

          <dl className="mt-5 rounded-2xl border border-border-card bg-bg-page/65 px-4 py-3.5 space-y-2 text-left text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-xs font-bold text-text-muted">
                <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Email</span>
              </dt>
              <dd className="font-semibold text-heading text-right break-all">
                {profile.email}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-xs font-bold text-text-muted">Status Akun</dt>
              <dd className="font-extrabold text-on-mint">Aktif</dd>
            </div>
            {Boolean(profile.statusUpdatedAt || profile.createdAt) && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-xs font-bold text-text-muted">
                  Terdaftar Sejak
                </dt>
                <dd className="font-semibold text-heading tabular-nums">
                  {formatFirestoreDateTime(profile.createdAt, false)}
                </dd>
              </div>
            )}
          </dl>

          {logoutError && (
            <p
              role="alert"
              className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-error-border bg-error-bg px-3.5 py-2.5 text-sm font-semibold text-error"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{logoutError}</span>
            </p>
          )}

          <div className="mt-6">
            <button
              type="button"
              disabled={isLoggingOut}
              onClick={handleLogoutClick}
              className="w-full h-[50px] rounded-full bg-bg-page hover:bg-border-card/50 border-2 border-border-input text-heading text-[15px] font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {isLoggingOut ? (
                <Loader2
                  className="w-4 h-4 animate-spin motion-safe-spin"
                  aria-hidden="true"
                />
              ) : (
                <LogOut className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isLoggingOut ? 'Keluar...' : 'Keluar'}</span>
            </button>
          </div>
        </section>
      </div>

      <footer className="relative z-0 shrink-0 pb-1 sm:pb-2">
        <BottomEducationScene />
      </footer>
    </main>
  );
}
