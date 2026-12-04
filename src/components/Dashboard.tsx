import { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { db } from '../firebase';
import {
  buildAbsenDocId,
  fetchAbsenDatangFromServer,
  formatWitaDateKey,
  formatWitaJamMenit,
  formatWitaTanggalLengkap,
  mapAbsenSnapshotData,
  submitAbsenDatang,
  type AbsenDatangRecord,
} from '../services/absensi';
import { formatFirestoreDateTime, type UserProfile } from '../services/userProfile';
import { BottomEducationScene, SkyBackdrop } from './LoginDecorations';
import MadrasahLogo from './MadrasahLogo';

interface DashboardProps {
  profile: UserProfile;
  onLogout: () => Promise<void>;
}

const ABSEN_CHECK_ERROR_MESSAGE =
  'Status absen belum bisa dicek. Periksa internet lalu coba lagi.';
const ABSEN_SUBMIT_ERROR_MESSAGE =
  'Absen belum tersimpan. Periksa internet lalu coba lagi.';

export default function Dashboard({ profile, onLogout }: DashboardProps) {
  const [nowDate, setNowDate] = useState(() => new Date());
  const todayDateKey = formatWitaDateKey(nowDate);
  const todayLabel = formatWitaTanggalLengkap(nowDate);
  const absenId = buildAbsenDocId(profile.uid, todayDateKey);

  const [todayAbsen, setTodayAbsen] = useState<AbsenDatangRecord | null>(null);
  const [isCheckingAbsen, setIsCheckingAbsen] = useState(true);
  const [hasAbsenCheckError, setHasAbsenCheckError] = useState(false);
  const [absenCheckRetryCount, setAbsenCheckRetryCount] = useState(0);
  const [isSubmittingAbsen, setIsSubmittingAbsen] = useState(false);
  const [absenSuccessMessage, setAbsenSuccessMessage] = useState('');
  const [absenErrorMessage, setAbsenErrorMessage] = useState('');
  const isSubmittingRef = useRef(false);

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  // Perbarui tanggal WITA secara otomatis bila halaman tetap terbuka melewati tengah malam
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = new Date();
      if (formatWitaDateKey(current) !== todayDateKey) {
        setNowDate(current);
        setAbsenSuccessMessage('');
        setAbsenErrorMessage('');
        setHasAbsenCheckError(false);
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [todayDateKey]);

  // Cek status absen datang hari ini secara real-time pada dokumen "{uid}_{tanggal}"
  useEffect(() => {
    if (profile.role !== 'guru' || profile.status !== 'active') {
      setIsCheckingAbsen(false);
      setHasAbsenCheckError(false);
      return;
    }

    let isMounted = true;
    setIsCheckingAbsen(true);
    setHasAbsenCheckError(false);
    setTodayAbsen(null);

    const unsubscribe = onSnapshot(
      doc(db, 'absensi', absenId),
      (snapshot) => {
        if (!isMounted) return;
        setHasAbsenCheckError(false);

        if (snapshot.exists()) {
          const mapped = mapAbsenSnapshotData(
            snapshot.id,
            snapshot.data() as Record<string, unknown>,
          );
          if (mapped.waktuDatang) {
            setTodayAbsen(mapped);
            setIsCheckingAbsen(false);
          } else {
            void fetchAbsenDatangFromServer(absenId)
              .then((serverRecord) => {
                if (!isMounted) return;
                if (serverRecord) {
                  setTodayAbsen(serverRecord);
                } else {
                  setTodayAbsen(mapped);
                }
                setHasAbsenCheckError(false);
                setIsCheckingAbsen(false);
              })
              .catch(() => {
                if (!isMounted) return;
                setTodayAbsen(mapped);
                setHasAbsenCheckError(false);
                setIsCheckingAbsen(false);
              });
          }
        } else {
          setTodayAbsen(null);
          setIsCheckingAbsen(false);
        }
      },
      () => {
        if (!isMounted) return;
        setHasAbsenCheckError(true);
        setIsCheckingAbsen(false);
      },
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [absenId, absenCheckRetryCount, profile.role, profile.status]);

  const handleRetryCheckAbsen = () => {
    if (isCheckingAbsen || isSubmittingAbsen) return;
    setHasAbsenCheckError(false);
    setAbsenErrorMessage('');
    setAbsenSuccessMessage('');
    setIsCheckingAbsen(true);
    setAbsenCheckRetryCount((prev) => prev + 1);
  };

  const handleAbsenDatang = async () => {
    if (
      isSubmittingRef.current ||
      isSubmittingAbsen ||
      isCheckingAbsen ||
      hasAbsenCheckError ||
      todayAbsen ||
      profile.role !== 'guru' ||
      profile.status !== 'active'
    ) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmittingAbsen(true);
    setAbsenErrorMessage('');
    setAbsenSuccessMessage('');

    try {
      const savedRecord = await submitAbsenDatang({
        uid: profile.uid,
        namaLengkap: profile.namaLengkap,
        email: profile.email,
        tanggal: todayDateKey,
      });
      setTodayAbsen(savedRecord);
      setAbsenSuccessMessage('Absen datang hari ini berhasil dicatat.');
    } catch {
      try {
        const existingServerRecord = await fetchAbsenDatangFromServer(absenId);
        if (existingServerRecord) {
          setTodayAbsen(existingServerRecord);
          setAbsenSuccessMessage('Absen datang hari ini sudah tercatat.');
          return;
        }
      } catch {
        // Tetap tampilkan pesan ramah tanpa rincian teknis
      }
      setAbsenErrorMessage(ABSEN_SUBMIT_ERROR_MESSAGE);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmittingAbsen(false);
    }
  };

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

  const waktuDatangLabel = todayAbsen?.waktuDatang
    ? formatWitaJamMenit(todayAbsen.waktuDatang)
    : '';
  const hasClockedInToday = Boolean(todayAbsen);
  const isButtonDisabled =
    isCheckingAbsen ||
    hasAbsenCheckError ||
    isSubmittingAbsen ||
    hasClockedInToday;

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

          {/* Tanggal hari ini format Indonesia (WITA) */}
          <div className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl border border-border-card bg-bg-page/75 px-3.5 py-2 text-sm font-extrabold text-heading">
            <Calendar className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>{todayLabel}</span>
          </div>

          {/* Area Absen Datang */}
          <div className="mt-4 space-y-3">
            {absenSuccessMessage && (
              <p
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-mint/75 px-3.5 py-2.5 text-sm font-bold text-on-mint"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{absenSuccessMessage}</span>
              </p>
            )}

            {hasAbsenCheckError && (
              <div
                role="alert"
                className="rounded-2xl border border-error-border bg-error-bg px-3.5 py-3 text-sm font-semibold text-error space-y-2.5"
              >
                <p className="flex items-start text-left gap-2">
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{ABSEN_CHECK_ERROR_MESSAGE}</span>
                </p>
                <button
                  type="button"
                  onClick={handleRetryCheckAbsen}
                  disabled={isCheckingAbsen || isSubmittingAbsen}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-error-border bg-bg-surface px-4 py-1.5 text-xs font-extrabold text-heading hover:bg-bg-page transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Coba lagi</span>
                </button>
              </div>
            )}

            {!hasAbsenCheckError && absenErrorMessage && (
              <p
                role="alert"
                className="flex items-center justify-center gap-2 rounded-2xl border border-error-border bg-error-bg px-3.5 py-2.5 text-sm font-semibold text-error"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{absenErrorMessage}</span>
              </p>
            )}

            <button
              type="button"
              disabled={isButtonDisabled}
              onClick={handleAbsenDatang}
              className={`w-full min-h-[54px] px-5 py-3 rounded-full text-[15.5px] font-extrabold tracking-wide flex items-center justify-center gap-2.5 transition-all duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                hasClockedInToday
                  ? 'bg-mint/85 text-on-mint border-2 border-emerald-200 cursor-default shadow-none'
                  : isButtonDisabled
                    ? 'bg-primary/70 text-on-primary cursor-not-allowed shadow-none'
                    : 'bg-primary hover:bg-primary-hover text-on-primary shadow-[0_4px_0_var(--color-primary-shadow),0_8px_16px_-4px_rgba(21,63,156,0.32)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow)] cursor-pointer'
              }`}
            >
              {isCheckingAbsen || isSubmittingAbsen ? (
                <Loader2
                  className="w-5 h-5 animate-spin motion-safe-spin shrink-0"
                  aria-hidden="true"
                />
              ) : hasClockedInToday ? (
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="w-5 h-5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isCheckingAbsen
                  ? 'Memeriksa absen...'
                  : isSubmittingAbsen
                    ? 'Menyimpan...'
                    : hasClockedInToday
                      ? waktuDatangLabel
                        ? `Sudah absen datang pukul ${waktuDatangLabel}`
                        : 'Sudah absen datang hari ini'
                      : 'Absen Datang'}
              </span>
            </button>
          </div>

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
