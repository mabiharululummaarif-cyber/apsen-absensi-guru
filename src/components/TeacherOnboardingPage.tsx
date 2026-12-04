import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  Loader2,
  LogOut,
  Mail,
  UserRound,
} from 'lucide-react';
import {
  NAMA_LENGKAP_MAX_LENGTH,
  createUserProfile,
  validateNamaLengkap,
} from '../services/userProfile';
import { BottomEducationScene, SkyBackdrop } from './LoginDecorations';
import MadrasahLogo from './MadrasahLogo';

interface TeacherOnboardingPageProps {
  uid: string;
  email: string;
  emailVerified: boolean;
  initialDisplayName?: string | null;
  onLogout: () => Promise<void>;
}

export default function TeacherOnboardingPage({
  uid,
  email,
  emailVerified,
  initialDisplayName,
  onLogout,
}: TeacherOnboardingPageProps) {
  const [namaLengkap, setNamaLengkap] = useState(() =>
    (initialDisplayName ?? '').trim().slice(0, NAMA_LENGKAP_MAX_LENGTH),
  );
  const [fieldError, setFieldError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isMobileKeyboardOpen, setIsMobileKeyboardOpen] = useState(false);

  const isSubmittingRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const baseHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 800,
  );

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 768px) and (hover: hover)').matches
    ) {
      nameInputRef.current?.focus();
    }
  }, []);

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

      setIsMobileKeyboardOpen(vv.height < baseHeightRef.current * 0.78);
    };

    vv.addEventListener('resize', handleViewportResize);
    return () => vv.removeEventListener('resize', handleViewportResize);
  }, []);

  useEffect(() => {
    if (!showConfirmDialog || isSaving) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowConfirmDialog(false);
        window.setTimeout(() => nameInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showConfirmDialog, isSaving]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      showConfirmDialog ||
      isSubmittingRef.current ||
      isSaving ||
      isLoggingOut
    ) {
      return;
    }

    const validationMessage = validateNamaLengkap(namaLengkap);
    if (validationMessage) {
      setFieldError(validationMessage);
      nameInputRef.current?.focus();
      return;
    }

    setFieldError('');
    setSubmitError('');
    nameInputRef.current?.blur();
    setShowConfirmDialog(true);
  };

  const handleCancelConfirm = () => {
    if (isSubmittingRef.current || isSaving) return;
    setShowConfirmDialog(false);
    window.setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const handleConfirmSubmit = async () => {
    if (isSubmittingRef.current || isSaving || isLoggingOut) return;

    const trimmedNama = namaLengkap.trim();
    const validationMessage = validateNamaLengkap(trimmedNama);
    if (validationMessage) {
      setShowConfirmDialog(false);
      setFieldError(validationMessage);
      window.setTimeout(() => nameInputRef.current?.focus(), 0);
      return;
    }

    isSubmittingRef.current = true;
    setFieldError('');
    setSubmitError('');
    setIsSaving(true);

    try {
      await createUserProfile(uid, email, trimmedNama, emailVerified);
      // Navigasi ke status pending ditangani otomatis oleh onSnapshot di App.tsx
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message.toLowerCase() : '';
      if (
        rawMessage.includes('permission_denied') ||
        rawMessage.includes('permission-denied') ||
        rawMessage.includes('insufficient permissions')
      ) {
        setSubmitError(
          'Pendaftaran tidak dapat diproses karena akun sudah terdaftar atau akses ditolak. Coba muat ulang halaman.',
        );
      } else {
        setSubmitError(
          'Gagal mengirim pendaftaran. Periksa koneksi internet lalu coba lagi.',
        );
      }
      setShowConfirmDialog(false);
      isSubmittingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSwitchAccount = async () => {
    if (isSaving || isLoggingOut) return;
    setIsLoggingOut(true);
    setSubmitError('');
    try {
      await onLogout();
    } catch {
      setSubmitError('Gagal keluar dari akun Google. Coba lagi ya.');
      setIsLoggingOut(false);
    }
  };

  return (
    <main className="relative min-h-dvh w-full bg-bg-page overflow-x-hidden flex flex-col justify-between">
      <SkyBackdrop />

      <div
        className={`relative z-10 w-full max-w-[440px] mx-auto px-4 sm:px-0 flex-1 flex flex-col justify-start ${
          isMobileKeyboardOpen ? 'pt-2.5 pb-4' : 'pt-3 pb-4 sm:pt-5'
        }`}
      >
        <header className="flex flex-col items-center text-center">
          <MadrasahLogo compact={isMobileKeyboardOpen} />

          <p className="mt-2.5 text-[14.5px] sm:text-[15.5px] font-semibold text-heading tracking-tight leading-snug">
            MA Biharul Ulum Ma&apos;arif
          </p>

          <span className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-0.5 rounded-lg bg-mint text-on-mint text-[11px] font-extrabold tracking-wider">
            <CalendarCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>APSEN · ABSENSI GURU</span>
          </span>
        </header>

        {!isMobileKeyboardOpen && (
          <div className="mt-5 mb-4 text-center">
            <h1 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-heading leading-tight">
              Pendaftaran Akun Guru
            </h1>
            <p className="mt-1.5 text-[14px] sm:text-[15px] font-semibold text-text-muted leading-snug">
              Lengkapi nama lengkap beserta gelar sebelum ditinjau oleh admin.
            </p>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2.5 rounded-2xl border border-error-border bg-error-bg px-3.5 py-2.5 text-sm font-semibold text-error"
          >
            <AlertCircle
              className="w-4 h-4 text-error shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{submitError}</span>
          </div>
        )}

        <section
          aria-label="Formulir pendaftaran akun guru"
          className={`bg-bg-surface rounded-[24px] sm:rounded-[28px] border border-border-card px-5 py-5 sm:px-7 sm:py-6 shadow-[0_4px_10px_-2px_rgba(11,42,91,0.08),0_14px_28px_-6px_rgba(30,91,216,0.18),0_24px_44px_-12px_rgba(11,42,91,0.12),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(185,211,250,0.45)] ${
            isMobileKeyboardOpen ? 'mt-3' : ''
          }`}
        >
          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            <div>
              <label
                htmlFor="nama-lengkap"
                className="flex items-center gap-2 text-sm sm:text-[15px] font-extrabold text-heading mb-1"
              >
                <UserRound className="w-4 h-4 text-heading shrink-0" aria-hidden="true" />
                <span>Nama lengkap beserta gelar</span>
              </label>
              <input
                ref={nameInputRef}
                id="nama-lengkap"
                name="namaLengkap"
                type="text"
                autoComplete="name"
                maxLength={NAMA_LENGKAP_MAX_LENGTH}
                value={namaLengkap}
                disabled={isSaving || isLoggingOut}
                onFocus={() => {
                  if (
                    typeof window !== 'undefined' &&
                    window.matchMedia('(max-width: 767px)').matches
                  ) {
                    setIsMobileKeyboardOpen(true);
                  }
                }}
                onBlur={() => {
                  if (typeof window === 'undefined') return;
                  window.setTimeout(() => {
                    const vv = window.visualViewport;
                    if (!vv || vv.height >= baseHeightRef.current * 0.85) {
                      setIsMobileKeyboardOpen(false);
                    }
                  }, 120);
                }}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={
                  fieldError ? 'nama-lengkap-error' : 'nama-lengkap-hint'
                }
                onChange={(e) => {
                  setNamaLengkap(e.target.value);
                  if (fieldError) setFieldError('');
                  if (submitError) setSubmitError('');
                }}
                placeholder="Contoh: Ahmad Fauzi, S.Pd."
                className={`w-full h-[48px] sm:h-[52px] px-4 rounded-2xl border-2 bg-bg-surface text-[16px] font-semibold text-heading placeholder:font-semibold placeholder:text-text-placeholder transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-70 disabled:cursor-not-allowed ${
                  fieldError
                    ? 'border-error focus:border-error focus:ring-3 focus:ring-error/20'
                    : 'border-border-input focus:border-primary focus:ring-3 focus:ring-primary/20'
                }`}
              />
              {fieldError ? (
                <p
                  id="nama-lengkap-error"
                  role="alert"
                  className="mt-1.5 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-error"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{fieldError}</span>
                </p>
              ) : (
                <p
                  id="nama-lengkap-hint"
                  className="mt-1 text-xs font-semibold text-text-muted"
                >
                  Periksa atau tambahkan gelar Anda jika belum lengkap.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="google-email"
                className="flex items-center gap-2 text-sm sm:text-[15px] font-extrabold text-heading mb-1"
              >
                <Mail className="w-4 h-4 text-heading shrink-0" aria-hidden="true" />
                <span>Email</span>
              </label>
              <div className="relative">
                <input
                  id="google-email"
                  type="email"
                  value={email}
                  readOnly
                  disabled
                  aria-readonly="true"
                  className="w-full h-[48px] sm:h-[52px] pl-4 pr-11 rounded-2xl border-2 border-border-card bg-bg-page/75 text-[15px] font-semibold text-text-muted cursor-not-allowed select-none"
                />
                <CheckCircle2
                  className="w-5 h-5 text-success absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1 text-xs font-semibold text-text-muted">
                Otomatis dari akun Google terverifikasi dan tidak dapat diubah.
              </p>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={isSaving || isLoggingOut}
                className="w-full h-[48px] sm:h-[54px] rounded-full bg-primary hover:bg-primary-hover text-on-primary text-base sm:text-[17px] font-extrabold tracking-wide shadow-[0_4px_0_var(--color-primary-shadow),0_8px_16px_-4px_rgba(21,63,156,0.35)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow),0_4px_8px_-2px_rgba(21,63,156,0.3)] disabled:opacity-75 disabled:cursor-not-allowed disabled:translate-y-0 flex items-center justify-center gap-2 transition-[transform,box-shadow,background-color] duration-150 cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary"
              >
                {isSaving && (
                  <Loader2 className="w-5 h-5 animate-spin motion-safe-spin" aria-hidden="true" />
                )}
                <span>
                  {isSaving ? 'Mengirim pendaftaran...' : 'Daftar'}
                </span>
              </button>
            </div>
          </form>

          <div className="mt-3.5 text-center">
            <button
              type="button"
              disabled={isSaving || isLoggingOut}
              onClick={handleSwitchAccount}
              className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-text-muted hover:text-heading transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed py-1 px-2 rounded-lg"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{isLoggingOut ? 'Keluar...' : 'Ganti akun Google'}</span>
            </button>
          </div>
        </section>
      </div>

      <footer className="relative z-0 shrink-0 pb-1 sm:pb-2">
        <BottomEducationScene hidden={isMobileKeyboardOpen} />
      </footer>

      {showConfirmDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-confirm-title"
          onClick={handleCancelConfirm}
          className="fixed inset-0 z-50 bg-heading/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-bg-surface rounded-[24px] border border-border-card p-5 sm:p-6 text-left shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-bg-page border border-border-card text-primary flex items-center justify-center shrink-0">
                <UserRound className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="onboarding-confirm-title"
                  className="text-base sm:text-[17px] font-extrabold text-heading leading-snug"
                >
                  Apakah nama lengkap dan gelar Anda sudah benar?
                </h2>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-border-card bg-bg-page/75 px-4 py-3.5">
              <p className="text-xs font-bold text-text-muted">
                Nama yang akan didaftarkan
              </p>
              <p className="mt-1 text-base sm:text-lg font-extrabold text-heading leading-snug break-words">
                {namaLengkap.trim()}
              </p>
            </div>

            <div className="mt-5 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
              <button
                type="button"
                disabled={isSaving || isLoggingOut}
                onClick={handleCancelConfirm}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-bg-page hover:bg-border-card/60 border-2 border-border-input text-sm font-extrabold text-heading whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Periksa Kembali
              </button>
              <button
                type="button"
                disabled={isSaving || isLoggingOut}
                onClick={handleConfirmSubmit}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-primary hover:bg-primary-hover text-sm font-extrabold text-on-primary shadow-[0_3px_0_var(--color-primary-shadow)] active:translate-y-[1px] active:shadow-none inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {isSaving && (
                  <Loader2
                    className="w-4 h-4 animate-spin motion-safe-spin"
                    aria-hidden="true"
                  />
                )}
                <span>{isSaving ? 'Menyimpan...' : 'Ya, Sudah Benar'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
