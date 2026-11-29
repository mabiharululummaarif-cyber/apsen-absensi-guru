import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { AKUN_DUMMY } from '../data/akunDummy';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface LoginPageProps {
  onLoginSuccess: (nama: string) => void;
}

export default function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [authError, setAuthError] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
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

    if (!password) {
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
    timeoutRef.current = window.setTimeout(() => {
      const isMatch =
        trimmedEmail.toLowerCase() === AKUN_DUMMY.email.toLowerCase() &&
        password === AKUN_DUMMY.password;

      if (isMatch) {
        onLoginSuccess(AKUN_DUMMY.nama);
      } else {
        setAuthError('Email atau password belum cocok. Coba lagi ya.');
        setIsChecking(false);
      }
    }, 1000);
  };

  return (
    <main className="min-h-dvh w-full bg-[#F8F5F5] flex items-center justify-center px-4 py-8 sm:px-6">
      <section
        aria-labelledby="apsen-title"
        className="w-full max-w-[400px] bg-white rounded-2xl border border-[#EAE0E1] shadow-[0_14px_40px_-16px_rgba(107,23,33,0.12)] overflow-hidden"
      >
        <div className="h-1.5 w-full bg-[#7A1C24]" aria-hidden="true" />

        <div className="px-6 py-8 sm:px-8 sm:py-9">
          <header className="text-center mb-7">
            <div
              className="mx-auto mb-3.5 w-11 h-11 rounded-xl bg-[#7A1C24] text-white flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(122,28,36,0.35)]"
              aria-hidden="true"
            >
              <span className="font-[family-name:var(--font-display)] text-xl font-bold leading-none tracking-tight">
                A
              </span>
            </div>

            <h1
              id="apsen-title"
              className="font-[family-name:var(--font-display)] text-[28px] sm:text-[30px] font-bold tracking-tight text-[#1F1718] leading-tight"
            >
              Apsen
            </h1>
            <p className="mt-1 text-sm font-medium text-[#6B5B5D]">
              Absensi Guru
            </p>
          </header>

          {authError && (
            <p
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {authError}
            </p>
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
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-[#8A797B]"
                  aria-hidden="true"
                />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  aria-invalid={Boolean(emailError)}
                  aria-describedby={emailError ? 'email-error' : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError('');
                    if (authError) setAuthError('');
                  }}
                  placeholder="nama@sekolah.sch.id"
                  className={`w-full h-11 pl-10 pr-3.5 rounded-xl border bg-white text-[15px] text-[#1F1718] placeholder:text-[#A39395] transition-colors duration-150 focus:outline-none focus:ring-3 ${
                    emailError
                      ? 'border-red-600 focus:border-red-600 focus:ring-red-600/15'
                      : 'border-[#DDD0D2] focus:border-[#7A1C24] focus:ring-[#7A1C24]/15'
                  }`}
                />
              </div>
              {emailError && (
                <p id="email-error" role="alert" className="mt-1.5 text-xs text-red-600">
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
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-[#8A797B]"
                  aria-hidden="true"
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? 'password-error' : undefined}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (passwordError) setPasswordError('');
                    if (authError) setAuthError('');
                  }}
                  placeholder="Masukkan password"
                  className={`w-full h-11 pl-10 pr-11 rounded-xl border bg-white text-[15px] text-[#1F1718] placeholder:text-[#A39395] transition-colors duration-150 focus:outline-none focus:ring-3 ${
                    passwordError
                      ? 'border-red-600 focus:border-red-600 focus:ring-red-600/15'
                      : 'border-[#DDD0D2] focus:border-[#7A1C24] focus:ring-[#7A1C24]/15'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[#7D6C6E] hover:text-[#7A1C24] hover:bg-[#FAF5F5] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A1C24]"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                  )}
                </button>
              </div>
              {passwordError && (
                <p id="password-error" role="alert" className="mt-1.5 text-xs text-red-600">
                  {passwordError}
                </p>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isChecking}
                className="w-full h-11 rounded-xl bg-[#7A1C24] hover:bg-[#64151C] active:bg-[#521016] disabled:opacity-70 disabled:cursor-not-allowed text-white text-[15px] font-semibold tracking-wide transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#7A1C24]"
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
