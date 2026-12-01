import { useRef, useState } from 'react';
import { FirebaseError } from 'firebase/app';
import { signInWithPopup } from 'firebase/auth';
import {
  AlertCircle,
  CalendarCheck,
  Info,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { auth, ensureAuthPersistence, googleProvider } from '../firebase';
import { BottomEducationScene, SkyBackdrop } from './LoginDecorations';
import MadrasahLogo from './MadrasahLogo';

interface LoginErrorInfo {
  message: string;
  canRetry: boolean;
}

// Petakan semua kemungkinan kegagalan Google Sign-In ke pesan bahasa Indonesia tanpa kode teknis
function getGoogleLoginError(error: unknown): LoginErrorInfo {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      message:
        'Koneksi internet tidak stabil. Periksa jaringan Anda dan coba kembali.',
      canRetry: true,
    };
  }

  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/network-request-failed':
      case 'auth/timeout':
        return {
          message:
            'Koneksi internet tidak stabil. Periksa jaringan Anda dan coba kembali.',
          canRetry: true,
        };
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
      case 'auth/user-cancelled':
        return {
          message: 'Proses login dibatalkan.',
          canRetry: true,
        };
      case 'auth/popup-blocked':
        return {
          message:
            'Jendela login Google terblokir oleh browser. Izinkan pop-up pada browser Anda, lalu coba kembali.',
          canRetry: true,
        };
      case 'auth/unauthorized-domain':
      case 'auth/auth-domain-config-required':
        return {
          message:
            'Domain aplikasi belum terdaftar pada pengaturan keamanan. Silakan hubungi administrator.',
          canRetry: false,
        };
      case 'auth/user-disabled':
      case 'auth/account-exists-with-different-credential':
      case 'auth/credential-already-in-use':
      case 'auth/rejected-credential':
      case 'auth/user-token-expired':
      case 'auth/invalid-user-token':
        return {
          message:
            'Akun Google tidak dapat digunakan untuk masuk. Silakan coba akun lain atau hubungi administrator.',
          canRetry: true,
        };
      case 'auth/too-many-requests':
        return {
          message:
            'Terlalu banyak percobaan masuk. Tunggu beberapa saat, lalu coba kembali.',
          canRetry: true,
        };
      case 'auth/operation-not-allowed':
      case 'auth/app-not-authorized':
      case 'auth/invalid-api-key':
        return {
          message:
            'Layanan masuk dengan Google belum aktif. Silakan hubungi administrator.',
          canRetry: false,
        };
      case 'auth/web-storage-unsupported':
        return {
          message:
            'Penyimpanan browser tidak mendukung sesi login. Aktifkan cookie atau gunakan browser lain, lalu coba kembali.',
          canRetry: true,
        };
      default:
        return {
          message:
            'Terjadi kendala saat masuk. Silakan coba kembali beberapa saat lagi.',
          canRetry: true,
        };
    }
  }

  return {
    message:
      'Terjadi kendala saat masuk. Silakan coba kembali beberapa saat lagi.',
    canRetry: true,
  };
}

function GoogleLogoIcon() {
  return (
    <svg
      className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3.02c-1.08.72-2.46 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.12A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.26A7.2 7.2 0 0 1 4.9 12c0-.78.14-1.55.37-2.26V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.12Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.69 1.27 6.62l4 3.12c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

export default function LoginPage() {
  const [authError, setAuthError] = useState<LoginErrorInfo | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const isSigningInRef = useRef(false);

  const handleGoogleSignIn = async () => {
    if (isSigningInRef.current || isChecking) return;

    isSigningInRef.current = true;
    setAuthError(null);
    setIsChecking(true);

    try {
      await ensureAuthPersistence();
      await signInWithPopup(auth, googleProvider);
      // Perubahan status auth ditangani otomatis oleh onAuthStateChanged di App.tsx
    } catch (error) {
      console.error('Gagal login dengan Google:', error);
      setAuthError(getGoogleLoginError(error));
    } finally {
      isSigningInRef.current = false;
      setIsChecking(false);
    }
  };

  return (
    <main className="relative w-full min-h-dvh bg-bg-page overflow-x-hidden flex flex-col justify-between">
      <SkyBackdrop />

      {/* Bagian atas & tengah: identitas tetap di atas, judul dan kartu login tertata rapi */}
      <div className="relative z-10 w-full max-w-[440px] mx-auto px-4 sm:px-0 flex-1 flex flex-col justify-start pt-4 pb-2 sm:pt-6 sm:pb-3">
        {/* Bagian 1: Identitas yayasan dan madrasah rapat di atas */}
        <header className="flex flex-col items-center text-center">
          <MadrasahLogo />

          <p className="mt-2 text-[14.5px] sm:text-[15.5px] font-semibold text-heading tracking-tight leading-snug">
            MA Biharul Ulum Ma&apos;arif
          </p>

          <span className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-lg bg-mint text-on-mint text-[11px] font-extrabold tracking-wider">
            <CalendarCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>APSEN · ABSENSI GURU</span>
          </span>
        </header>

        {/* Bagian 2 & 3: Pembuka formulir di bawah identitas madrasah */}
        <div className="mt-[clamp(18px,4.5dvh,42px)] [@media(max-height:640px)]:mt-3 mb-4 [@media(max-height:640px)]:mb-3 sm:mb-5 text-center">
          <h1 className="text-[clamp(18px,5.4vw,22px)] sm:text-[24px] font-bold tracking-tight text-heading leading-tight whitespace-nowrap">
            Selamat Datang, Bapak/Ibu Guru!
          </h1>
          <p className="mt-1.5 text-[14px] sm:text-[15px] font-semibold text-text-muted leading-snug">
            Silakan masuk untuk mencatat kehadiran Anda.
          </p>
        </div>

        {/* Area tengah-bawah: pesan error (jika ada) dan kartu login */}
        <div className="mt-auto mb-[clamp(16px,5dvh,56px)] [@media(max-height:640px)]:mb-3 md:mt-0 md:mb-0">
          {/* Pesan error login tunggal di atas kartu */}
          {authError && (
            <div
              role="alert"
              aria-live="assertive"
              className="mb-3 rounded-2xl border border-error-border bg-error-bg px-3.5 py-3 text-[13.5px] sm:text-sm font-semibold text-error shadow-xs"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="w-4 h-4 text-error shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="flex-1 min-w-0">
                  <p className="leading-snug">{authError.message}</p>
                  {authError.canRetry && (
                    <button
                      type="button"
                      disabled={isChecking}
                      onClick={handleGoogleSignIn}
                      className="mt-2.5 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-full bg-bg-surface hover:bg-error-bg border border-error-border text-error text-xs sm:text-[13px] font-extrabold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error"
                    >
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Coba Lagi</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Kartu login putih bersih dengan efek 3D lembut */}
          <section
            aria-label="Masuk dengan Google Apsen"
            className="bg-bg-surface rounded-[24px] sm:rounded-[28px] border border-border-card px-4 py-5 sm:px-7 sm:py-6 shadow-[0_4px_10px_-2px_rgba(11,42,91,0.08),0_14px_28px_-6px_rgba(30,91,216,0.18),0_24px_44px_-12px_rgba(11,42,91,0.12),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(185,211,250,0.45)]"
          >
            <button
              type="button"
              disabled={isChecking}
              onClick={handleGoogleSignIn}
              className="w-full h-[46px] sm:h-[50px] px-3 sm:px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary shadow-[0_4px_0_var(--color-primary-shadow),0_8px_16px_-4px_rgba(21,63,156,0.35)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow),0_4px_8px_-2px_rgba(21,63,156,0.3)] disabled:opacity-75 disabled:cursor-not-allowed disabled:translate-y-0 flex flex-row items-center justify-center gap-2 sm:gap-2.5 transition-[transform,box-shadow,background-color] duration-150 cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary"
            >
              {isChecking ? (
                <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 animate-spin motion-safe-spin shrink-0" aria-hidden="true" />
              ) : (
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white flex items-center justify-center shadow-xs shrink-0">
                  <GoogleLogoIcon />
                </span>
              )}
              <span className="whitespace-nowrap tracking-normal text-[clamp(12px,3.6vw,15px)] sm:text-[15.5px] font-extrabold leading-none">
                {isChecking
                  ? 'Menghubungkan ke Google...'
                  : 'Masuk / Daftar dengan Google'}
              </span>
            </button>

            <p className="mt-3.5 flex items-center justify-center gap-1.5 text-center text-xs sm:text-sm font-semibold text-text-muted">
              <Info className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span>Masuk otomatis memakai akun Google Anda.</span>
            </p>

            {/* Petunjuk singkat untuk guru baru yang pertama kali mendaftar */}
            <div className="mt-4 pt-3.5 border-t border-border-card/80 text-left">
              <p className="text-[13.5px] sm:text-sm font-bold text-heading leading-snug">
                Pertama kali menggunakan APSEN?
              </p>
              <p className="mt-1 text-[13px] sm:text-[13.5px] font-semibold text-text-muted leading-relaxed">
                Masuk menggunakan akun Google pribadi Anda. Lengkapi nama dan
                gelar pada tahap pendaftaran. Setelah itu, tunggu persetujuan
                administrator sebelum dapat menggunakan fitur absensi.
              </p>
            </div>
          </section>
        </div>
      </div>

      {/* Bagian bawah: gedung madrasah tetap di posisi bawah */}
      <footer className="relative z-0 shrink-0 pb-1 sm:pb-2">
        <BottomEducationScene />
      </footer>
    </main>
  );
}
