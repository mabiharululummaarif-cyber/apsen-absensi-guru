import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FirebaseError } from 'firebase/app';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { AlertCircle, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { auth } from '../firebase';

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
  const emailInputRef = useRef<HTMLInputElement>(null);

  // Fokus otomatis ke kolom email hanya pada layar laptop/desktop agar keyboard HP tidak muncul mendadak
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 768px)').matches
    ) {
      emailInputRef.current?.focus();
    }
  }, []);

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

  return (
    <main className="min-h-dvh w-full bg-[#FAF8F8] grid grid-cols-1 md:grid-cols-12 items-stretch">
      {/* Panel kiri marun gelap (menjadi header ringkas di layar HP) */}
      <aside
        aria-label="Informasi Apsen"
        className="md:col-span-5 lg:col-span-6 bg-[linear-gradient(155deg,#7A1C24_0%,#581017_60%,#430A10_100%)] text-white px-6 py-7 sm:px-8 sm:py-8 md:px-12 md:py-12 lg:px-16 flex flex-col justify-center"
      >
        <div className="max-w-md mx-auto md:mx-0 w-full">
          <div className="flex items-center gap-3 mb-5 md:mb-10">
            <div
              className="w-10 h-10 md:w-11 md:h-11 rounded-xl bg-white text-[#6E1720] flex items-center justify-center shadow-[0_6px_18px_-4px_rgba(0,0,0,0.28)] shrink-0"
              aria-hidden="true"
            >
              <span className="font-[family-name:var(--font-display)] text-lg md:text-xl font-bold leading-none">
                A
              </span>
            </div>
            <span className="font-[family-name:var(--font-display)] text-xl md:text-2xl font-bold tracking-tight text-white">
              Apsen
            </span>
          </div>

          <h1 className="font-[family-name:var(--font-display)] text-2xl sm:text-[28px] md:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
            Selamat datang kembali
          </h1>
          <p className="mt-2 md:mt-3 text-sm md:text-base text-[#F5E4E5] leading-relaxed">
            Masuk untuk mulai mencatat kehadiran
          </p>
        </div>
      </aside>

      {/* Panel kanan form login di latar terang */}
      <section
        aria-labelledby="login-form-heading"
        className="md:col-span-7 lg:col-span-6 flex items-start md:items-center justify-center px-4 py-7 sm:px-6 sm:py-10 md:px-10 lg:px-14"
      >
        <div className="w-full max-w-[420px] bg-white rounded-2xl border border-[#EAE0E1] shadow-[0_14px_40px_-18px_rgba(90,19,26,0.10)] px-5 py-7 sm:px-8 sm:py-9">
          <header className="mb-6">
            <h2
              id="login-form-heading"
              className="font-[family-name:var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-[#1F1718]"
            >
              Masuk ke Akun
            </h2>
            <p className="mt-1 text-sm font-medium text-[#5C4D4F]">
              Absensi Guru
            </p>
          </header>

          {authError && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-sm text-[#881313]"
            >
              <AlertCircle
                className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-[#2D2224] mb-1.5"
              >
                Email
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-[#736365]"
                  aria-hidden="true"
                />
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
                  aria-invalid={Boolean(emailError)}
                  aria-describedby={emailError ? 'email-error' : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError('');
                    if (authError) setAuthError('');
                  }}
                  placeholder="nama@sekolah.sch.id"
                  className={`w-full h-12 pl-10 pr-4 rounded-xl border bg-white text-base text-[#1F1718] placeholder:text-[#78686A] transition-colors duration-150 focus:outline-none focus:ring-3 disabled:opacity-70 disabled:cursor-not-allowed ${
                    emailError
                      ? 'border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#B91C1C]/20'
                      : 'border-[#D5C6C8] focus:border-[#7A1C24] focus:ring-[#7A1C24]/20'
                  }`}
                />
              </div>
              {emailError && (
                <p id="email-error" role="alert" className="mt-1.5 text-xs font-medium text-[#B91C1C]">
                  {emailError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-[#2D2224] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-[#736365]"
                  aria-hidden="true"
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  disabled={isChecking}
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? 'password-error' : undefined}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError) setPasswordError('');
                    if (authError) setAuthError('');
                  }}
                  placeholder="Masukkan password"
                  className={`w-full h-12 pl-10 pr-12 rounded-xl border bg-white text-base text-[#1F1718] placeholder:text-[#78686A] transition-colors duration-150 focus:outline-none focus:ring-3 disabled:opacity-70 disabled:cursor-not-allowed ${
                    passwordError
                      ? 'border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#B91C1C]/20'
                      : 'border-[#D5C6C8] focus:border-[#7A1C24] focus:ring-[#7A1C24]/20'
                  }`}
                />
                <button
                  type="button"
                  disabled={isChecking}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-0 top-0 h-12 w-12 rounded-r-xl flex items-center justify-center text-[#5C4D4F] hover:text-[#7A1C24] hover:bg-[#FAF5F5] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#5C4D4F] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#7A1C24]"
                >
                  {showPassword ? (
                    <EyeOff className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-5 h-5" aria-hidden="true" />
                  )}
                </button>
              </div>
              {passwordError && (
                <p id="password-error" role="alert" className="mt-1.5 text-xs font-medium text-[#B91C1C]">
                  {passwordError}
                </p>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isChecking}
                className="w-full h-12 rounded-xl bg-[#7A1C24] hover:bg-[#64151C] active:bg-[#521016] disabled:opacity-70 disabled:cursor-not-allowed text-white text-base font-semibold tracking-wide transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#7A1C24]"
              >
                {isChecking ? 'Memeriksa...' : 'Masuk'}
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
