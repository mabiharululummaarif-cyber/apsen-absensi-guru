import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FirebaseError } from 'firebase/app';
import { signInWithEmailAndPassword } from 'firebase/auth';
import {
  AlertCircle,
  CalendarCheck,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  LogIn,
  Mail,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  BottomMadrasahScene,
  FloatingBookIcon,
  FloatingChecklistIcon,
  GoldBurst,
  SkyBackdrop,
} from './LoginDecorations';
import MadrasahLogo from './MadrasahLogo';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Petakan kode error Firebase ke pesan aman tanpa membocorkan detail teknis
function getLoginErrorMessage(error: unknown): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
  }

  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/user-not-found':
      case 'auth/wrong-password':
      case 'auth/invalid-email':
        return 'Email atau password belum cocok. Coba lagi ya.';
      case 'auth/too-many-requests':
        return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
      case 'auth/network-request-failed':
        return 'Koneksi bermasalah. Periksa internet lalu coba lagi.';
      default:
        return 'Terjadi kendala. Coba lagi ya.';
    }
  }

  return 'Terjadi kendala. Coba lagi ya.';
}

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [authError, setAuthError] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [isMobileKeyboardOpen, setIsMobileKeyboardOpen] = useState(false);

  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const submitButtonRef = useRef<HTMLButtonElement>(null);
  const baseHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 800,
  );

  // Fokus otomatis ke kolom email hanya di laptop agar keyboard HP tidak muncul mendadak
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 768px) and (hover: hover)').matches
    ) {
      emailInputRef.current?.focus();
    }
  }, []);

  // Deteksi keyboard HP via visualViewport agar dekorasi otomatis diringkas saat layar menyempit
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;

    const vv = window.visualViewport;
    const handleViewportResize = () => {
      const isMobileWidth = window.matchMedia('(max-width: 767px)').matches;
      if (!isMobileWidth) {
        setIsMobileKeyboardOpen(false);
        return;
      }

      if (vv.height > baseHeightRef.current) {
        baseHeightRef.current = vv.height;
      }

      const shrunkByKeyboard = vv.height < baseHeightRef.current * 0.78;
      setIsMobileKeyboardOpen(shrunkByKeyboard);
    };

    vv.addEventListener('resize', handleViewportResize);
    return () => vv.removeEventListener('resize', handleViewportResize);
  }, []);

  // Saat input difokuskan di HP, ringkas dekorasi sementara & pastikan kolom + tombol Masuk terlihat
  const handleFieldFocus = (target: 'email' | 'password') => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 767px)').matches
    ) {
      setIsMobileKeyboardOpen(true);
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.setTimeout(() => {
        const elementToKeepVisible =
          target === 'password' ? submitButtonRef.current : emailInputRef.current;
        elementToKeepVisible?.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'nearest',
        });
      }, 220);
    }
  };

  const handleFieldBlur = () => {
    if (typeof window === 'undefined') return;
    window.setTimeout(() => {
      const active = document.activeElement;
      const stillInFormInput =
        active === emailInputRef.current || active === passwordInputRef.current;

      if (!stillInFormInput) {
        const vv = window.visualViewport;
        const viewportNormal = !vv || vv.height >= baseHeightRef.current * 0.85;
        if (viewportNormal) {
          setIsMobileKeyboardOpen(false);
        }
      }
    }, 120);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isChecking) return;

    const trimmedEmail = email.trim();
    let nextEmailError = '';
    let nextPasswordError = '';

    if (!trimmedEmail) {
      nextEmailError = 'Email belum diisi';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextEmailError = 'Format email belum benar, contoh: nama@sekolah.sch.id';
    }

    if (!password.trim()) {
      nextPasswordError = 'Password belum diisi';
    } else if (password.length < 6) {
      nextPasswordError = 'Password minimal 6 karakter';
    }

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setAuthError('');

    if (nextEmailError || nextPasswordError) {
      return;
    }

    setIsChecking(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
      // Navigasi ke Dashboard ditangani otomatis oleh onAuthStateChanged di App.tsx
    } catch (error) {
      setAuthError(getLoginErrorMessage(error));
      setIsChecking(false);
    }
  };

  const hasAnyError = Boolean(authError || emailError || passwordError);

  return (
    <main
      className={`relative w-full bg-bg-page overflow-x-hidden flex flex-col justify-between ${
        isMobileKeyboardOpen || hasAnyError
          ? 'min-h-dvh overflow-y-auto'
          : 'h-dvh sm:h-auto sm:min-h-dvh overflow-y-auto sm:overflow-y-visible'
      }`}
    >
      <SkyBackdrop />

      {/* Konten utama responsif: muat 1 layar penuh di HP saat keyboard tertutup */}
      <div
        className={`relative z-10 w-full max-w-[540px] mx-auto px-4 sm:px-6 flex-1 flex flex-col ${
          isMobileKeyboardOpen
            ? 'justify-start pt-2.5 pb-4'
            : 'justify-evenly sm:justify-center pt-3 pb-1 sm:pt-6 sm:pb-3'
        }`}
      >
        {/* Header identitas madrasah & sapaan */}
        <header
          className={`relative transition-all duration-150 ${
            isMobileKeyboardOpen ? 'mb-2.5' : 'mb-2 sm:mb-4'
          }`}
        >
          {/* Ilustrasi buku & kalender (hanya di layar lebih luas agar HP tetap lapang) */}
          <FloatingBookIcon className="pointer-events-none hidden sm:block absolute -left-8 md:-left-14 top-20 w-20 h-20 drop-shadow-[0_8px_14px_rgba(30,91,216,0.16)]" />
          <FloatingChecklistIcon className="pointer-events-none hidden sm:block absolute -right-8 md:-right-14 top-16 w-20 h-20 drop-shadow-[0_8px_14px_rgba(30,91,216,0.16)]" />

          {/* Di HP: logo & identitas sejajar horizontal agar hemat tinggi layar; di >= sm: tengah */}
          <div className="flex items-center justify-center gap-3 sm:flex-col sm:gap-0 sm:text-center">
            <div className="relative inline-flex items-start justify-center shrink-0">
              <MadrasahLogo
                className={
                  isMobileKeyboardOpen
                    ? 'w-12 h-12 border-[3px]'
                    : 'w-14 h-14 border-[3px] sm:w-[84px] sm:h-[84px] sm:border-4'
                }
              />
              {!isMobileKeyboardOpen && (
                <GoldBurst className="hidden sm:block w-6 h-6 sm:w-7 sm:h-7 -ml-1 -mt-1" />
              )}
            </div>

            <div className="min-w-0 text-left sm:text-center sm:mt-2">
              <p className="text-[15px] sm:text-xl font-extrabold text-heading tracking-tight leading-snug">
                MA Biharul Ulum Ma&apos;arif
              </p>

              <div className="mt-1 sm:mt-1.5 flex sm:justify-center">
                <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-full bg-mint text-on-mint text-[11px] sm:text-[13px] font-extrabold tracking-wide shadow-[0_2px_8px_rgba(18,147,90,0.12)]">
                  <CalendarCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                  <span>Apsen - absensi guru</span>
                </span>
              </div>
            </div>
          </div>

          {!isMobileKeyboardOpen && (
            <div className="text-center mt-2 sm:mt-3.5">
              <h1 className="text-[22px] min-[390px]:text-[25px] sm:text-[34px] font-extrabold tracking-tight text-heading leading-tight inline-flex items-center justify-center flex-wrap gap-x-1.5">
                <span>Halo, Bapak/Ibu</span>
                <span className="relative inline-block">
                  <span>Guru!</span>
                  <svg
                    viewBox="0 0 110 14"
                    fill="none"
                    aria-hidden="true"
                    className="w-full h-2 sm:h-2.5 -mt-0.5 block"
                  >
                    <path
                      d="M4 9C32 3 76 3 106 7"
                      stroke="#FFC83D"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                  </svg>
                  <GoldBurst className="hidden sm:block absolute -right-7 -top-3 w-6 h-6" />
                </span>
              </h1>

              <p className="mt-0.5 sm:mt-1 text-[14px] sm:text-base font-semibold text-text-muted">
                Semangat ngajar hari ini.
              </p>
            </div>
          )}
        </header>

        <div className="w-full max-w-[440px] mx-auto">
          {/* Pesan error login di atas kartu */}
          {authError && (
            <div
              role="alert"
              className="mb-2.5 sm:mb-3.5 flex items-start gap-2.5 rounded-2xl border-2 border-error-border bg-error-bg px-3.5 py-2.5 sm:px-4 sm:py-3 text-sm sm:text-[15px] font-semibold text-error shadow-sm"
            >
              <AlertCircle
                className="w-5 h-5 text-error shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{authError}</span>
            </div>
          )}

          {/* Kartu putih bulat lembut */}
          <section
            aria-label="Form masuk Apsen"
            className="bg-bg-surface/95 backdrop-blur-xs rounded-[24px] sm:rounded-[28px] border-2 border-border-card px-4 py-4 sm:px-7 sm:py-7 shadow-[0_16px_36px_-16px_rgba(30,91,216,0.20)]"
          >
            <form onSubmit={handleSubmit} noValidate className="space-y-3 sm:space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="flex items-center gap-1.5 sm:gap-2 text-sm sm:text-[15px] font-extrabold text-heading mb-1 sm:mb-1.5"
                >
                  <Mail className="w-4 h-4 text-heading shrink-0" aria-hidden="true" />
                  <span>Email</span>
                </label>
                <input
                  ref={emailInputRef}
                  id="email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={email}
                  disabled={isChecking}
                  onFocus={() => handleFieldFocus('email')}
                  onBlur={handleFieldBlur}
                  aria-invalid={Boolean(emailError)}
                  aria-describedby={emailError ? 'email-error' : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError('');
                    if (authError) setAuthError('');
                  }}
                  placeholder="nama@sekolah.sch.id"
                  className={`w-full h-[48px] sm:h-[54px] px-4 sm:px-5 rounded-full border-2 bg-bg-surface text-[16px] font-semibold text-heading placeholder:font-semibold placeholder:text-text-placeholder transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-70 disabled:cursor-not-allowed ${
                    emailError
                      ? 'border-error focus:border-error focus:ring-3 focus:ring-error/20'
                      : 'border-border-input focus:border-primary focus:ring-3 focus:ring-primary/20'
                  }`}
                />
                {emailError && (
                  <p
                    id="email-error"
                    role="alert"
                    className="mt-1 px-2 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-error"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{emailError}</span>
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="flex items-center gap-1.5 sm:gap-2 text-sm sm:text-[15px] font-extrabold text-heading mb-1 sm:mb-1.5"
                >
                  <Lock className="w-4 h-4 text-heading shrink-0" aria-hidden="true" />
                  <span>Password</span>
                </label>
                <div className="relative">
                  <input
                    ref={passwordInputRef}
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    disabled={isChecking}
                    onFocus={() => handleFieldFocus('password')}
                    onBlur={handleFieldBlur}
                    aria-invalid={Boolean(passwordError)}
                    aria-describedby={passwordError ? 'password-error' : undefined}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                      if (authError) setAuthError('');
                    }}
                    placeholder="Masukkan password"
                    className={`w-full h-[48px] sm:h-[54px] pl-4 sm:pl-5 pr-12 sm:pr-14 rounded-full border-2 bg-bg-surface text-[16px] font-semibold text-heading placeholder:font-semibold placeholder:text-text-placeholder transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-70 disabled:cursor-not-allowed ${
                      passwordError
                        ? 'border-error focus:border-error focus:ring-3 focus:ring-error/20'
                        : 'border-border-input focus:border-primary focus:ring-3 focus:ring-primary/20'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={isChecking}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-0.5 top-0.5 h-[44px] w-[44px] sm:h-[50px] sm:w-[50px] rounded-full flex items-center justify-center text-heading hover:text-primary hover:bg-bg-page disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-heading transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-primary"
                  >
                    {showPassword ? (
                      <EyeOff className="w-5 h-5" aria-hidden="true" />
                    ) : (
                      <Eye className="w-5 h-5" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {passwordError && (
                  <p
                    id="password-error"
                    role="alert"
                    className="mt-1 px-2 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-error"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{passwordError}</span>
                  </p>
                )}
              </div>

              <div className="pt-1 pb-1.5">
                <button
                  ref={submitButtonRef}
                  type="submit"
                  disabled={isChecking}
                  className="w-full h-[50px] sm:h-[58px] rounded-full bg-primary hover:bg-primary-hover text-on-primary text-base sm:text-[17px] font-extrabold tracking-wide shadow-[0_5px_0_var(--color-primary-shadow)] sm:shadow-[0_6px_0_var(--color-primary-shadow)] active:translate-y-[3px] active:shadow-[0_2px_0_var(--color-primary-shadow)] sm:active:shadow-[0_3px_0_var(--color-primary-shadow)] disabled:opacity-75 disabled:cursor-not-allowed disabled:translate-y-0 flex items-center justify-center gap-2 transition-[transform,box-shadow,background-color] duration-150 cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary"
                >
                  {isChecking ? (
                    <Loader2 className="w-5 h-5 animate-spin motion-safe-spin" aria-hidden="true" />
                  ) : (
                    <LogIn className="w-5 h-5" aria-hidden="true" />
                  )}
                  <span>{isChecking ? 'Memeriksa...' : 'Masuk'}</span>
                </button>
              </div>
            </form>

            <p className="mt-2.5 sm:mt-4 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-text-muted">
              <Info className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span>Lupa password? Hubungi admin.</span>
            </p>
          </section>
        </div>
      </div>

      {/* Ilustrasi gedung madrasah & guru (disembunyikan sementara saat keyboard HP terbuka) */}
      <footer className="relative z-0 mt-1 sm:mt-2 shrink-0">
        <BottomMadrasahScene hidden={isMobileKeyboardOpen} />
      </footer>
    </main>
  );
}
