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
import { BottomEducationScene, SkyBackdrop } from './LoginDecorations';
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

  // Deteksi keyboard HP via visualViewport agar form diprioritaskan saat keyboard muncul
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
          : 'h-dvh overflow-hidden sm:h-auto sm:min-h-dvh sm:overflow-visible'
      }`}
    >
      <SkyBackdrop />

      {/* Bagian atas & tengah: identitas madrasah, pembuka formulir rata kiri, dan kartu login */}
      <div
        className={`relative z-10 w-full max-w-[440px] mx-auto px-4 sm:px-0 flex-1 flex flex-col ${
          isMobileKeyboardOpen
            ? 'justify-start pt-2.5 pb-3'
            : 'justify-start pt-3 pb-2 sm:pt-4 sm:pb-3 md:justify-center'
        }`}
      >
        {/* Bagian 1: Identitas yayasan dan madrasah */}
        <header
          className={`flex flex-col items-center text-center ${
            isMobileKeyboardOpen ? 'mb-3' : ''
          }`}
        >
          <MadrasahLogo compact={isMobileKeyboardOpen} />

          <p className="mt-2 text-[14.5px] sm:text-[15.5px] font-semibold text-heading tracking-tight leading-snug">
            MA Biharul Ulum Ma&apos;arif
          </p>

          <span className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-lg bg-mint text-on-mint text-[11px] font-extrabold tracking-wider">
            <CalendarCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>APSEN · ABSENSI GURU</span>
          </span>
        </header>

        {/* Bagian 2 & 3: Pembuka formulir (judul dominan + subjudul) rata kiri sejajar dengan kartu */}
        {!isMobileKeyboardOpen && (
          <div className="mt-4 sm:mt-5 mb-3.5 sm:mb-4 text-left">
            <h1 className="text-[30px] min-[390px]:text-[32px] sm:text-[34px] font-extrabold tracking-tight text-heading leading-[1.12]">
              Selamat Datang,
              <br />
              Bapak/Ibu Guru!
            </h1>
            <p className="mt-2 text-[14px] sm:text-[15.5px] font-semibold text-text-muted leading-snug">
              Silakan masuk untuk mencatat kehadiran Anda.
            </p>
          </div>
        )}

        {/* Pesan error login di atas kartu */}
        {authError && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2.5 rounded-2xl border border-error-border bg-error-bg px-3.5 py-2.5 text-sm font-semibold text-error"
          >
            <AlertCircle
              className="w-4 h-4 text-error shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{authError}</span>
          </div>
        )}

        {/* Bagian tengah: kartu login putih bersih dengan efek 3D lembut */}
        <section
          aria-label="Form masuk Apsen"
          className="bg-bg-surface rounded-[24px] sm:rounded-[28px] border border-border-card px-4 py-4 sm:px-7 sm:py-6 shadow-[0_4px_10px_-2px_rgba(11,42,91,0.08),0_14px_28px_-6px_rgba(30,91,216,0.18),0_24px_44px_-12px_rgba(11,42,91,0.12),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(185,211,250,0.45)]"
        >
          <form onSubmit={handleSubmit} noValidate className="space-y-3 sm:space-y-4">
            <div>
              <label
                htmlFor="email"
                className="flex items-center gap-2 text-sm sm:text-[15px] font-extrabold text-heading mb-1"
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
                className={`w-full h-[46px] sm:h-[52px] px-4 rounded-2xl border-2 bg-bg-surface text-[16px] font-semibold text-heading placeholder:font-semibold placeholder:text-text-placeholder transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-70 disabled:cursor-not-allowed ${
                  emailError
                    ? 'border-error focus:border-error focus:ring-3 focus:ring-error/20'
                    : 'border-border-input focus:border-primary focus:ring-3 focus:ring-primary/20'
                }`}
              />
              {emailError && (
                <p
                  id="email-error"
                  role="alert"
                  className="mt-1 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-error"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{emailError}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="password"
                className="flex items-center gap-2 text-sm sm:text-[15px] font-extrabold text-heading mb-1"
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
                  className={`w-full h-[46px] sm:h-[52px] pl-4 pr-12 rounded-2xl border-2 bg-bg-surface text-[16px] font-semibold text-heading placeholder:font-semibold placeholder:text-text-placeholder transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-70 disabled:cursor-not-allowed ${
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
                  className="absolute right-0.5 top-0.5 h-[42px] w-[44px] sm:h-[48px] sm:w-[48px] rounded-xl flex items-center justify-center text-heading hover:text-primary hover:bg-bg-page disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-heading transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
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
                  className="mt-1 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-error"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{passwordError}</span>
                </p>
              )}
            </div>

            <div className="pt-1 pb-1">
              <button
                ref={submitButtonRef}
                type="submit"
                disabled={isChecking}
                className="w-full h-[48px] sm:h-[54px] rounded-full bg-primary hover:bg-primary-hover text-on-primary text-base sm:text-[17px] font-extrabold tracking-wide shadow-[0_4px_0_var(--color-primary-shadow),0_8px_16px_-4px_rgba(21,63,156,0.35)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow),0_4px_8px_-2px_rgba(21,63,156,0.3)] disabled:opacity-75 disabled:cursor-not-allowed disabled:translate-y-0 flex items-center justify-center gap-2 transition-[transform,box-shadow,background-color] duration-150 cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary"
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

          <p className="mt-2.5 sm:mt-3.5 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-text-muted">
            <Info className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>Lupa password? Hubungi admin.</span>
          </p>
        </section>
      </div>

      {/* Bagian bawah: gedung madrasah proporsional (+ aksen kecil guru, buku, kalender di laptop) */}
      <footer className="relative z-0 shrink-0 pb-1 sm:pb-2">
        <BottomEducationScene hidden={isMobileKeyboardOpen} />
      </footer>
    </main>
  );
}
