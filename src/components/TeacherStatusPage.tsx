import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Ban,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  Send,
  UserRound,
  XCircle,
} from 'lucide-react';
import {
  NAMA_LENGKAP_MAX_LENGTH,
  formatFirestoreDateTime,
  resubmitRejectedRegistration,
  updatePendingTeacherName,
  validateNamaLengkap,
  type UserProfile,
} from '../services/userProfile';
import { BottomEducationScene, SkyBackdrop } from './LoginDecorations';
import MadrasahLogo from './MadrasahLogo';

interface TeacherStatusPageProps {
  profile: UserProfile;
  actorUid: string;
  onRefreshStatus: () => void;
  onLogout: () => Promise<void>;
}

export default function TeacherStatusPage({
  profile,
  actorUid,
  onRefreshStatus,
  onLogout,
}: TeacherStatusPageProps) {
  const [namaLengkap, setNamaLengkap] = useState(profile.namaLengkap);
  const [fieldError, setFieldError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [isEditingPendingName, setIsEditingPendingName] = useState(false);
  const [pendingNamaInput, setPendingNamaInput] = useState(profile.namaLengkap);
  const [pendingFieldError, setPendingFieldError] = useState('');
  const [pendingSaveSuccess, setPendingSaveSuccess] = useState('');
  const [isUpdatingPendingName, setIsUpdatingPendingName] = useState(false);

  useEffect(() => {
    setNamaLengkap(profile.namaLengkap);
    if (!isEditingPendingName) {
      setPendingNamaInput(profile.namaLengkap);
    }
  }, [profile.namaLengkap, profile.status, isEditingPendingName]);

  useEffect(() => {
    if (profile.status !== 'pending') {
      setIsEditingPendingName(false);
      setPendingFieldError('');
      setPendingSaveSuccess('');
      setIsUpdatingPendingName(false);
    }
  }, [profile.status]);

  const handleLogoutClick = async () => {
    if (isLoggingOut || isSaving || isUpdatingPendingName) return;
    setSubmitError('');
    setIsLoggingOut(true);
    try {
      await onLogout();
    } catch {
      setSubmitError('Terjadi kendala saat keluar. Coba lagi ya.');
      setIsLoggingOut(false);
    }
  };

  const handleRefreshClick = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setStatusMessage('Memeriksa pembaruan status akun...');
    onRefreshStatus();
    window.setTimeout(() => {
      setIsRefreshing(false);
      setStatusMessage('Status akun sudah tersinkron dengan server.');
    }, 600);
  };

  const handleResubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving || isLoggingOut) return;

    const validationMessage = validateNamaLengkap(namaLengkap);
    if (validationMessage) {
      setFieldError(validationMessage);
      return;
    }

    setFieldError('');
    setSubmitError('');
    setIsSaving(true);

    try {
      await resubmitRejectedRegistration(
        profile.docId ?? profile.uid,
        profile.email,
        namaLengkap,
        actorUid,
        profile.rawStatus ?? 'rejected',
      );
      // Perubahan status menjadi 'pending' ditangani otomatis oleh onSnapshot di App.tsx
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : '';
      if (rawMessage.includes('PERMISSION_DENIED')) {
        setSubmitError(
          'Pengajuan ulang ditolak oleh aturan keamanan. Muat ulang halaman untuk memeriksa status terbaru.',
        );
      } else {
        setSubmitError(
          'Gagal mengajukan ulang pendaftaran. Periksa koneksi internet lalu coba lagi.',
        );
      }
      setIsSaving(false);
    }
  };

  const isPending = profile.status === 'pending';
  const isRejected = profile.status === 'rejected';
  const isBlocked = profile.status === 'blocked';

  const handleOpenPendingEdit = () => {
    if (!isPending || isUpdatingPendingName || isLoggingOut) return;
    setPendingNamaInput(profile.namaLengkap);
    setPendingFieldError('');
    setSubmitError('');
    setPendingSaveSuccess('');
    setIsEditingPendingName(true);
  };

  const handleCancelPendingEdit = () => {
    if (isUpdatingPendingName) return;
    setPendingNamaInput(profile.namaLengkap);
    setPendingFieldError('');
    setSubmitError('');
    setIsEditingPendingName(false);
  };

  const handleSavePendingName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isPending || isUpdatingPendingName || isLoggingOut) return;

    const validationMessage = validateNamaLengkap(pendingNamaInput);
    if (validationMessage) {
      setPendingFieldError(validationMessage);
      return;
    }

    setPendingFieldError('');
    setSubmitError('');
    setPendingSaveSuccess('');
    setIsUpdatingPendingName(true);

    try {
      await updatePendingTeacherName(
        profile.docId ?? profile.uid,
        pendingNamaInput,
      );
      setIsEditingPendingName(false);
      setPendingSaveSuccess(
        'Nama lengkap berhasil diperbarui. Akun Anda tetap menunggu persetujuan admin.',
      );
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message.toLowerCase() : '';
      if (
        rawMessage.includes('permission_denied') ||
        rawMessage.includes('permission-denied') ||
        rawMessage.includes('insufficient permissions')
      ) {
        setSubmitError(
          'Perubahan nama tidak dapat disimpan karena status akun Anda sudah berubah. Muat ulang halaman untuk melihat status terbaru.',
        );
      } else {
        setSubmitError(
          'Gagal menyimpan perubahan nama. Periksa koneksi internet lalu coba lagi.',
        );
      }
    } finally {
      setIsUpdatingPendingName(false);
    }
  };

  return (
    <main className="relative min-h-dvh w-full bg-bg-page overflow-x-hidden flex flex-col justify-between">
      <SkyBackdrop />

      <div className="relative z-10 w-full max-w-[460px] mx-auto px-4 sm:px-0 pt-4 pb-6 sm:pt-7 flex-1 flex flex-col justify-center">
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
          aria-labelledby="teacher-status-title"
          className="bg-bg-surface rounded-[24px] sm:rounded-[28px] border border-border-card px-5 py-6 sm:px-7 sm:py-7 shadow-[0_4px_10px_-2px_rgba(11,42,91,0.08),0_14px_28px_-6px_rgba(30,91,216,0.16),inset_0_1px_0_rgba(255,255,255,0.95)]"
        >
          <div className="flex flex-col items-center text-center">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${
                isPending
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : isRejected
                    ? 'bg-error-bg border-error-border text-error'
                    : 'bg-slate-100 border-slate-300 text-slate-700'
              }`}
            >
              {isPending ? (
                <Clock className="w-7 h-7" aria-hidden="true" />
              ) : isRejected ? (
                <XCircle className="w-7 h-7" aria-hidden="true" />
              ) : (
                <Ban className="w-7 h-7" aria-hidden="true" />
              )}
            </div>

            <h1
              id="teacher-status-title"
              className="mt-4 text-xl sm:text-[22px] font-extrabold tracking-tight text-heading leading-snug"
            >
              {isPending
                ? 'Pendaftaran Sedang Ditinjau Admin'
                : isRejected
                  ? 'Pendaftaran Ditolak Admin'
                  : 'Akun Diblokir oleh Admin'}
            </h1>

            <p className="mt-2 text-sm sm:text-[15px] font-semibold text-text-muted leading-relaxed">
              {isPending
                ? 'Terima kasih telah mendaftar. Admin utama sedang memeriksa identitas Anda secara manual sebelum akun diaktifkan.'
                : isRejected
                  ? 'Periksa alasan penolakan di bawah ini, perbaiki nama lengkap beserta gelar Anda, lalu ajukan ulang pendaftaran.'
                  : 'Akun Google ini diblokir oleh administrator dan tidak dapat mengakses aplikasi APSEN ataupun mendaftar ulang.'}
            </p>
          </div>

          {isRejected && (
            <div
              role="note"
              className="mt-5 rounded-2xl border border-error-border bg-error-bg px-4 py-3.5 text-left"
            >
              <p className="text-xs font-extrabold uppercase tracking-wider text-error">
                Alasan Penolakan Admin
              </p>
              <p className="mt-1 text-sm font-bold text-heading leading-relaxed">
                {profile.statusReason?.trim() ||
                  'Data pendaftaran belum sesuai ketentuan verifikasi madrasah.'}
              </p>
            </div>
          )}

          {isBlocked && profile.statusReason?.trim() && (
            <div
              role="note"
              className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-left"
            >
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Keterangan Pemblokiran
              </p>
              <p className="mt-1 text-sm font-bold text-heading leading-relaxed">
                {profile.statusReason}
              </p>
            </div>
          )}

          {(isPending || isBlocked) && (
            <dl className="mt-5 rounded-2xl border border-border-card bg-bg-page/65 px-4 py-3.5 space-y-2.5 text-left text-sm">
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs font-bold text-text-muted">
                  Nama Lengkap Beserta Gelar
                </dt>
                <dd className="font-extrabold text-heading">
                  {profile.namaLengkap}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs font-bold text-text-muted">
                  Email Google
                </dt>
                <dd className="font-semibold text-heading break-all">
                  {profile.email}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs font-bold text-text-muted">
                  Waktu Pendaftaran
                </dt>
                <dd className="font-semibold text-heading tabular-nums">
                  {formatFirestoreDateTime(profile.createdAt)}
                </dd>
              </div>
            </dl>
          )}

          {isPending && pendingSaveSuccess && (
            <p
              role="status"
              aria-live="polite"
              className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-mint/75 px-3.5 py-2.5 text-left text-xs sm:text-sm font-bold text-on-mint"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{pendingSaveSuccess}</span>
            </p>
          )}

          {isPending && !isEditingPendingName && (
            <div className="mt-4">
              <button
                type="button"
                disabled={isUpdatingPendingName || isLoggingOut}
                onClick={handleOpenPendingEdit}
                className="w-full h-[46px] rounded-full bg-bg-surface hover:bg-bg-page border-2 border-primary/40 text-primary text-sm font-extrabold flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Periksa dan Edit Nama</span>
              </button>
            </div>
          )}

          {isPending && isEditingPendingName && (
            <form
              onSubmit={handleSavePendingName}
              noValidate
              className="mt-4 rounded-2xl border border-border-card bg-bg-page/60 p-4 space-y-3 text-left"
            >
              <div>
                <label
                  htmlFor="pending-edit-nama-lengkap"
                  className="flex items-center gap-2 text-sm font-extrabold text-heading mb-1.5"
                >
                  <UserRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Nama Lengkap Beserta Gelar</span>
                </label>
                <input
                  id="pending-edit-nama-lengkap"
                  name="pendingNamaLengkap"
                  type="text"
                  maxLength={NAMA_LENGKAP_MAX_LENGTH}
                  value={pendingNamaInput}
                  disabled={isUpdatingPendingName || isLoggingOut}
                  aria-invalid={Boolean(pendingFieldError)}
                  aria-describedby={
                    pendingFieldError ? 'pending-edit-nama-error' : undefined
                  }
                  onChange={(e) => {
                    setPendingNamaInput(e.target.value);
                    if (pendingFieldError) setPendingFieldError('');
                    if (submitError) setSubmitError('');
                  }}
                  placeholder="Contoh: Ahmad Fauzi, S.Pd."
                  className={`w-full h-[46px] px-3.5 rounded-xl border-2 bg-bg-surface text-[15px] font-semibold text-heading placeholder:text-text-placeholder focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-70 ${
                    pendingFieldError
                      ? 'border-error focus:border-error'
                      : 'border-border-input focus:border-primary'
                  }`}
                />
                {pendingFieldError && (
                  <p
                    id="pending-edit-nama-error"
                    role="alert"
                    className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-error"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{pendingFieldError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isUpdatingPendingName || isLoggingOut}
                  onClick={handleCancelPendingEdit}
                  className="h-10 px-4 rounded-xl bg-bg-surface hover:bg-border-card/50 border border-border-input text-sm font-extrabold text-heading cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingPendingName || isLoggingOut}
                  className="h-10 px-4 rounded-xl bg-primary hover:bg-primary-hover text-sm font-extrabold text-on-primary inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {isUpdatingPendingName && (
                    <Loader2
                      className="w-4 h-4 animate-spin motion-safe-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {isUpdatingPendingName ? 'Menyimpan...' : 'Simpan Nama'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {statusMessage && isPending && (
            <p
              role="status"
              className="mt-4 text-center text-xs font-bold text-primary"
            >
              {statusMessage}
            </p>
          )}

          {submitError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-2xl border border-error-border bg-error-bg px-3.5 py-2.5 text-sm font-semibold text-error"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{submitError}</span>
            </div>
          )}

          {isRejected && (
            <form onSubmit={handleResubmit} noValidate className="mt-5 space-y-3.5">
              <div>
                <label
                  htmlFor="resubmit-nama-lengkap"
                  className="flex items-center gap-2 text-sm font-extrabold text-heading mb-1"
                >
                  <UserRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Perbaiki nama lengkap beserta gelar</span>
                </label>
                <input
                  id="resubmit-nama-lengkap"
                  name="namaLengkap"
                  type="text"
                  maxLength={NAMA_LENGKAP_MAX_LENGTH}
                  value={namaLengkap}
                  disabled={isSaving || isLoggingOut}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={
                    fieldError ? 'resubmit-nama-error' : undefined
                  }
                  onChange={(e) => {
                    setNamaLengkap(e.target.value);
                    if (fieldError) setFieldError('');
                    if (submitError) setSubmitError('');
                  }}
                  placeholder="Contoh: Ahmad Fauzi, S.Pd."
                  className={`w-full h-[48px] px-4 rounded-2xl border-2 bg-bg-surface text-[15px] font-semibold text-heading placeholder:text-text-placeholder focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-70 ${
                    fieldError
                      ? 'border-error focus:border-error'
                      : 'border-border-input focus:border-primary'
                  }`}
                />
                {fieldError && (
                  <p
                    id="resubmit-nama-error"
                    role="alert"
                    className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-error"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{fieldError}</span>
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="resubmit-email"
                  className="flex items-center gap-2 text-sm font-extrabold text-heading mb-1"
                >
                  <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Email</span>
                </label>
                <div className="relative">
                  <input
                    id="resubmit-email"
                    type="email"
                    value={profile.email}
                    readOnly
                    disabled
                    aria-readonly="true"
                    className="w-full h-[46px] pl-4 pr-11 rounded-2xl border-2 border-border-card bg-bg-page/75 text-sm font-semibold text-text-muted cursor-not-allowed"
                  />
                  <CheckCircle2
                    className="w-4 h-4 text-success absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving || isLoggingOut}
                className="w-full h-[50px] rounded-full bg-primary hover:bg-primary-hover text-on-primary text-base font-extrabold tracking-wide shadow-[0_4px_0_var(--color-primary-shadow)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow)] disabled:opacity-75 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer"
              >
                {isSaving ? (
                  <Loader2
                    className="w-5 h-5 animate-spin motion-safe-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {isSaving
                    ? 'Mengajukan ulang...'
                    : 'Ajukan Ulang Pendaftaran'}
                </span>
              </button>
            </form>
          )}

          <div className="mt-6 space-y-2.5">
            {isPending && (
              <button
                type="button"
                disabled={isRefreshing || isLoggingOut || isUpdatingPendingName}
                onClick={handleRefreshClick}
                className="w-full h-[48px] rounded-full bg-primary hover:bg-primary-hover text-on-primary text-[15px] font-extrabold flex items-center justify-center gap-2 shadow-[0_4px_0_var(--color-primary-shadow)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow)] disabled:opacity-75 transition-all duration-150 cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isRefreshing ? 'animate-spin motion-safe-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Periksa Status Terbaru</span>
              </button>
            )}

            <button
              type="button"
              disabled={isLoggingOut || isSaving || isUpdatingPendingName}
              onClick={handleLogoutClick}
              className="w-full h-[48px] rounded-full bg-bg-page hover:bg-border-card/50 border-2 border-border-input text-heading text-[15px] font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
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
