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
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { auth, db } from '../firebase';
import {
  ABSEN_CHECKING_LOCATION_MESSAGE,
  ABSEN_LOCATION_MATCHED_MESSAGE,
  AbsenLocationCheckError,
  buildAbsenDocId,
  buildAbsenDocSignature,
  fetchAbsenDatangFromServer,
  formatWitaDateKey,
  formatWitaJamMenit,
  formatWitaTanggalLengkap,
  mapAbsenSnapshotData,
  submitAbsenDatang,
  submitAbsenPulang,
  type AbsenDatangRecord,
  type AbsenSubmitStage,
} from '../services/absensi';
import { formatFirestoreDateTime, type UserProfile } from '../services/userProfile';
import { BottomEducationScene, SkyBackdrop } from './LoginDecorations';
import MadrasahLogo from './MadrasahLogo';

interface DashboardProps {
  profile: UserProfile;
  isSessionActive?: boolean;
  onLogout: () => Promise<void>;
}

interface AbsenNotification {
  type: 'success' | 'error';
  text: string;
}

const ABSEN_CHECK_ERROR_MESSAGE =
  'Status absen belum bisa dicek. Periksa internet lalu coba lagi.';
const ABSEN_SUBMIT_ERROR_MESSAGE =
  'Absen belum tersimpan. Periksa internet lalu coba lagi.';
const ABSEN_PULANG_ERROR_MESSAGE =
  'Absen pulang belum tersimpan. Periksa internet lalu coba lagi.';
const NOTIFICATION_AUTO_DISMISS_MS = 5000;

export default function Dashboard({
  profile,
  isSessionActive = true,
  onLogout,
}: DashboardProps) {
  const [nowDate, setNowDate] = useState(() => new Date());
  const todayDateKey = formatWitaDateKey(nowDate);
  const todayLabel = formatWitaTanggalLengkap(nowDate);
  const absenId = buildAbsenDocId(profile.uid, todayDateKey);

  const [todayAbsen, setTodayAbsen] = useState<AbsenDatangRecord | null>(null);
  const todayAbsenRef = useRef<AbsenDatangRecord | null>(null);
  const lastKnownDocSigRef = useRef<string>('init');
  const ignoreNextDocChangeSigRef = useRef<string | null>(null);

  const [isCheckingAbsen, setIsCheckingAbsen] = useState(true);
  const [hasAbsenCheckError, setHasAbsenCheckError] = useState(false);
  const [absenCheckRetryCount, setAbsenCheckRetryCount] = useState(0);

  const [isSubmittingAbsen, setIsSubmittingAbsen] = useState(false);
  const [datangStage, setDatangStage] = useState<AbsenSubmitStage | null>(null);
  const isSubmittingRef = useRef(false);

  const [showPulangConfirm, setShowPulangConfirm] = useState(false);
  const [isSubmittingPulang, setIsSubmittingPulang] = useState(false);
  const [pulangStage, setPulangStage] = useState<AbsenSubmitStage | null>(null);
  const isSubmittingPulangRef = useRef(false);

  const [notification, setNotification] = useState<AbsenNotification | null>(
    null,
  );

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  useEffect(() => {
    todayAbsenRef.current = todayAbsen;
  }, [todayAbsen]);

  // Hilangkan pesan sukses/gagal otomatis setelah ~5 detik
  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => {
      setNotification(null);
    }, NOTIFICATION_AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [notification]);

  // Perbarui tanggal WITA secara otomatis bila halaman tetap terbuka melewati tengah malam
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = new Date();
      if (formatWitaDateKey(current) !== todayDateKey) {
        setNowDate(current);
        setNotification(null);
        setShowPulangConfirm(false);
        setHasAbsenCheckError(false);
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [todayDateKey]);

  // Tutup dialog konfirmasi absen pulang dengan tombol Escape bila tidak sedang menyimpan
  useEffect(() => {
    if (!showPulangConfirm || isSubmittingPulang) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowPulangConfirm(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPulangConfirm, isSubmittingPulang]);

  // Cek status absen datang & pulang hari ini secara real-time pada dokumen "{uid}_{tanggal}"
  useEffect(() => {
    if (!isSessionActive || isLoggingOut) return;

    if (profile.role !== 'guru' || profile.status !== 'active') {
      setIsCheckingAbsen(false);
      setHasAbsenCheckError(false);
      return;
    }

    let isMounted = true;
    setIsCheckingAbsen(true);
    setHasAbsenCheckError(false);
    setTodayAbsen(null);
    todayAbsenRef.current = null;
    lastKnownDocSigRef.current = 'init';
    ignoreNextDocChangeSigRef.current = null;

    const applySnapshotRecord = (nextRecord: AbsenDatangRecord | null) => {
      if (!isMounted) return;
      const nextSig = buildAbsenDocSignature(nextRecord);
      const prevSig = lastKnownDocSigRef.current;

      todayAbsenRef.current = nextRecord;
      setTodayAbsen(nextRecord);
      setHasAbsenCheckError(false);
      setIsCheckingAbsen(false);

      if (!nextRecord) {
        setShowPulangConfirm(false);
      }

      if (prevSig === 'init') {
        lastKnownDocSigRef.current = nextSig;
        return;
      }

      if (nextSig !== prevSig) {
        lastKnownDocSigRef.current = nextSig;
        if (ignoreNextDocChangeSigRef.current === nextSig) {
          ignoreNextDocChangeSigRef.current = null;
          setNotification((prev) => (prev?.type === 'error' ? null : prev));
        } else {
          setNotification(null);
        }
      }
    };

    const unsubscribe = onSnapshot(
      doc(db, 'absensi', absenId),
      (snapshot) => {
        if (!isMounted) return;

        if (snapshot.exists()) {
          const rawData = snapshot.data() as Record<string, unknown>;
          const mapped = mapAbsenSnapshotData(snapshot.id, rawData);
          const hasPendingDatang = !mapped.waktuDatang;
          const hasPendingPulang = 'waktuPulang' in rawData && !mapped.waktuPulang;

          if (!hasPendingDatang && !hasPendingPulang) {
            applySnapshotRecord(mapped);
          } else {
            void fetchAbsenDatangFromServer(absenId)
              .then((serverRecord) => {
                if (!isMounted) return;
                applySnapshotRecord(serverRecord ?? mapped);
              })
              .catch(() => {
                if (!isMounted) return;
                applySnapshotRecord(mapped);
              });
          }
        } else {
          applySnapshotRecord(null);
        }
      },
      () => {
        if (!isMounted || !auth.currentUser) return;
        setNotification(null);
        setHasAbsenCheckError(true);
        setIsCheckingAbsen(false);
      },
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [absenId, absenCheckRetryCount, profile.role, profile.status, isSessionActive, isLoggingOut]);

  const handleRetryCheckAbsen = () => {
    if (isCheckingAbsen || isSubmittingAbsen || isSubmittingPulang) return;
    setHasAbsenCheckError(false);
    setNotification(null);
    setIsCheckingAbsen(true);
    setAbsenCheckRetryCount((prev) => prev + 1);
  };

  const handleAbsenDatang = async () => {
    const liveAbsen = todayAbsenRef.current;
    if (
      isSubmittingRef.current ||
      isSubmittingAbsen ||
      isCheckingAbsen ||
      hasAbsenCheckError ||
      liveAbsen ||
      profile.role !== 'guru' ||
      profile.status !== 'active'
    ) {
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmittingAbsen(true);
    setDatangStage('checking_location');
    setNotification(null);

    try {
      const savedRecord = await submitAbsenDatang({
        uid: profile.uid,
        namaLengkap: profile.namaLengkap,
        email: profile.email,
        tanggal: todayDateKey,
        onStageChange: (stage) => {
          setDatangStage(stage);
          if (stage === 'saving') {
            setNotification({
              type: 'success',
              text: ABSEN_LOCATION_MATCHED_MESSAGE,
            });
          }
        },
      });
      const savedSig = buildAbsenDocSignature(savedRecord);
      ignoreNextDocChangeSigRef.current = savedSig;
      lastKnownDocSigRef.current = savedSig;
      todayAbsenRef.current = savedRecord;
      setTodayAbsen(savedRecord);
      setNotification({
        type: 'success',
        text: 'Absen datang hari ini berhasil dicatat.',
      });
    } catch (error) {
      if (error instanceof AbsenLocationCheckError) {
        setNotification({
          type: 'error',
          text: error.message,
        });
        return;
      }

      const latestLive = todayAbsenRef.current;
      if (latestLive?.waktuDatang) {
        setNotification({
          type: 'success',
          text: 'Absen datang hari ini berhasil dicatat.',
        });
        return;
      }
      try {
        const existingServerRecord = await fetchAbsenDatangFromServer(absenId);
        if (existingServerRecord?.waktuDatang) {
          const serverSig = buildAbsenDocSignature(existingServerRecord);
          ignoreNextDocChangeSigRef.current = serverSig;
          lastKnownDocSigRef.current = serverSig;
          todayAbsenRef.current = existingServerRecord;
          setTodayAbsen(existingServerRecord);
          setNotification({
            type: 'success',
            text: 'Absen datang hari ini berhasil dicatat.',
          });
          return;
        }
      } catch {
        // Tetap tampilkan pesan ramah tanpa rincian teknis
      }
      setNotification({
        type: 'error',
        text: ABSEN_SUBMIT_ERROR_MESSAGE,
      });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmittingAbsen(false);
      setDatangStage(null);
    }
  };

  const handleOpenPulangConfirm = () => {
    const liveAbsen = todayAbsenRef.current;
    if (
      isSubmittingPulangRef.current ||
      isSubmittingPulang ||
      isSubmittingAbsen ||
      isCheckingAbsen ||
      hasAbsenCheckError ||
      !liveAbsen ||
      Boolean(liveAbsen.waktuPulang) ||
      profile.role !== 'guru' ||
      profile.status !== 'active'
    ) {
      return;
    }

    setNotification(null);
    setShowPulangConfirm(true);
  };

  const handleConfirmAbsenPulang = async () => {
    const liveAbsen = todayAbsenRef.current;
    if (
      isSubmittingPulangRef.current ||
      isSubmittingPulang ||
      isSubmittingAbsen ||
      isCheckingAbsen ||
      hasAbsenCheckError ||
      !liveAbsen ||
      Boolean(liveAbsen.waktuPulang) ||
      profile.role !== 'guru' ||
      profile.status !== 'active'
    ) {
      return;
    }

    isSubmittingPulangRef.current = true;
    setShowPulangConfirm(false);
    setIsSubmittingPulang(true);
    setPulangStage('checking_location');
    setNotification(null);

    try {
      const savedRecord = await submitAbsenPulang({
        uid: profile.uid,
        tanggal: todayDateKey,
        onStageChange: (stage) => {
          setPulangStage(stage);
          if (stage === 'saving') {
            setNotification({
              type: 'success',
              text: ABSEN_LOCATION_MATCHED_MESSAGE,
            });
          }
        },
      });
      const savedSig = buildAbsenDocSignature(savedRecord);
      ignoreNextDocChangeSigRef.current = savedSig;
      lastKnownDocSigRef.current = savedSig;
      todayAbsenRef.current = savedRecord;
      setTodayAbsen(savedRecord);
      setNotification({
        type: 'success',
        text: 'Absen pulang hari ini berhasil dicatat.',
      });
    } catch (error) {
      if (error instanceof AbsenLocationCheckError) {
        setNotification({
          type: 'error',
          text: error.message,
        });
        return;
      }

      const latestLive = todayAbsenRef.current;
      if (latestLive?.waktuPulang) {
        setNotification({
          type: 'success',
          text: 'Absen pulang hari ini berhasil dicatat.',
        });
        return;
      }
      try {
        const existingServerRecord = await fetchAbsenDatangFromServer(absenId);
        if (existingServerRecord?.waktuPulang) {
          const serverSig = buildAbsenDocSignature(existingServerRecord);
          ignoreNextDocChangeSigRef.current = serverSig;
          lastKnownDocSigRef.current = serverSig;
          todayAbsenRef.current = existingServerRecord;
          setTodayAbsen(existingServerRecord);
          setNotification({
            type: 'success',
            text: 'Absen pulang hari ini berhasil dicatat.',
          });
          return;
        }
      } catch {
        // Tetap tampilkan pesan ramah tanpa rincian teknis
      }
      setNotification({
        type: 'error',
        text: ABSEN_PULANG_ERROR_MESSAGE,
      });
    } finally {
      isSubmittingPulangRef.current = false;
      setIsSubmittingPulang(false);
      setPulangStage(null);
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
  const waktuPulangLabel = todayAbsen?.waktuPulang
    ? formatWitaJamMenit(todayAbsen.waktuPulang)
    : '';
  const hasClockedInToday = Boolean(todayAbsen?.waktuDatang || todayAbsen);
  const hasClockedOutToday = Boolean(todayAbsen?.waktuPulang);
  const isAttendanceComplete = hasClockedInToday && hasClockedOutToday;

  const isDatangButtonDisabled =
    isCheckingAbsen ||
    hasAbsenCheckError ||
    isSubmittingAbsen ||
    isSubmittingPulang ||
    hasClockedInToday;
  const isPulangButtonDisabled =
    isCheckingAbsen ||
    hasAbsenCheckError ||
    isSubmittingAbsen ||
    isSubmittingPulang ||
    !hasClockedInToday ||
    hasClockedOutToday;

  return (
    <main className="relative min-h-dvh w-full bg-bg-page overflow-x-hidden flex flex-col justify-between">
      <SkyBackdrop />

      <div className="relative z-10 w-full max-w-[460px] mx-auto px-4 sm:px-0 pt-5 pb-6 flex-1 flex flex-col justify-center">
        <header className="flex flex-col items-center text-center mb-5 select-none">
          <MadrasahLogo compact />
          <p className="mt-2 text-[14.5px] font-semibold text-heading tracking-tight">
            MA Biharul Ulum Ma&apos;arif
          </p>
          <span className="inline-flex items-center gap-1.5 mt-1.5 text-[11px] font-extrabold tracking-wider text-on-mint">
            <CalendarCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>APSEN · ABSENSI GURU</span>
          </span>
        </header>

        <section
          aria-labelledby="dashboard-greeting"
          className="select-none bg-bg-surface rounded-[28px] border border-border-card px-5 py-6 sm:px-7 sm:py-7 text-center shadow-[0_4px_10px_-2px_rgba(11,42,91,0.08),0_14px_28px_-6px_rgba(30,91,216,0.16),inset_0_1px_0_rgba(255,255,255,0.95)]"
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
            Halo, <span className="select-text">{profile.namaLengkap}</span>
          </h1>

          {/* Tanggal hari ini format Indonesia (WITA) */}
          <div className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl border border-border-card bg-bg-page/75 px-3.5 py-2 text-sm font-extrabold text-heading">
            <Calendar className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>{todayLabel}</span>
          </div>

          {/* Area Absensi Hari Ini */}
          <div className="mt-4 space-y-3">
            {/* Notifikasi kecil sementara di atas kartu (maksimal satu pesan) */}
            {!hasAbsenCheckError && notification && (
              <div
                role={notification.type === 'error' ? 'alert' : 'status'}
                aria-live="polite"
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                  notification.type === 'success'
                    ? 'border-emerald-200 bg-mint/80 text-on-mint'
                    : 'border-error-border bg-error-bg text-error'
                }`}
              >
                {notification.type === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{notification.text}</span>
              </div>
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
                  disabled={isCheckingAbsen || isSubmittingAbsen || isSubmittingPulang}
                  className="min-h-[44px] px-4 rounded-full border border-error-border bg-bg-surface text-xs font-extrabold text-heading inline-flex items-center justify-center gap-1.5 hover:bg-bg-page transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Coba lagi</span>
                </button>
              </div>
            )}

            {/* Satu kartu "Absensi hari ini" berisi dua blok berdampingan */}
            <section
              aria-labelledby="absensi-hari-ini-title"
              className="rounded-2xl border border-border-card bg-bg-page/70 p-3.5 text-left space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="absensi-hari-ini-title"
                  className="text-sm font-extrabold text-heading"
                >
                  Absensi hari ini
                </h2>
                {isCheckingAbsen && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-text-muted">
                    <Loader2
                      className="w-3.5 h-3.5 animate-spin motion-safe-spin shrink-0"
                      aria-hidden="true"
                    />
                    <span>Memeriksa...</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {/* Blok Datang */}
                <div
                  className={`rounded-xl border px-3 py-3 transition-colors motion-reduce:transition-none ${
                    hasClockedInToday
                      ? 'bg-[#EFF6FF] border-[#1E5BD8]/40 text-[#1E5BD8]'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                      <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Datang</span>
                    </span>
                    {hasClockedInToday ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                    )}
                  </div>

                  <p className="mt-2 text-base font-extrabold tabular-nums leading-tight">
                    {isCheckingAbsen
                      ? '—'
                      : hasClockedInToday
                        ? waktuDatangLabel || 'Tercatat'
                        : '-'}
                  </p>
                  <p className="mt-0.5 text-[11px] font-bold">
                    {isCheckingAbsen
                      ? 'Memeriksa'
                      : hasClockedInToday
                        ? 'Sudah datang'
                        : 'Belum'}
                  </p>
                </div>

                {/* Blok Pulang */}
                <div
                  className={`rounded-xl border px-3 py-3 transition-colors motion-reduce:transition-none ${
                    hasClockedOutToday
                      ? 'bg-[#FEF3C7] border-[#D97706]/45 text-[#92400E]'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                      <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Pulang</span>
                    </span>
                    {hasClockedOutToday ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                    )}
                  </div>

                  <p className="mt-2 text-base font-extrabold tabular-nums leading-tight">
                    {isCheckingAbsen
                      ? '—'
                      : hasClockedOutToday
                        ? waktuPulangLabel || 'Tercatat'
                        : '-'}
                  </p>
                  <p className="mt-0.5 text-[11px] font-bold">
                    {isCheckingAbsen
                      ? 'Memeriksa'
                      : hasClockedOutToday
                        ? 'Sudah pulang'
                        : 'Belum'}
                  </p>
                </div>
              </div>
            </section>

            {/* Tombol aksi atau kalimat selesai */}
            {isAttendanceComplete ? (
              <p className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-mint/65 px-3.5 py-3 text-sm font-extrabold text-on-mint">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Absensi hari ini selesai. Terima kasih.</span>
              </p>
            ) : (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={isDatangButtonDisabled}
                  onClick={handleAbsenDatang}
                  className={`w-full min-h-[48px] px-5 py-3 rounded-full text-[15px] font-extrabold tracking-wide flex items-center justify-center gap-2 transition-all motion-reduce:transition-none motion-reduce:transform-none duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    hasClockedInToday
                      ? 'bg-slate-100 text-slate-600 border border-slate-200 cursor-not-allowed shadow-none'
                      : isDatangButtonDisabled
                        ? 'bg-[#1E5BD8]/70 text-white cursor-not-allowed shadow-none'
                        : 'bg-[#1E5BD8] hover:bg-primary-hover text-white shadow-[0_4px_0_var(--color-primary-shadow),0_8px_16px_-4px_rgba(21,63,156,0.32)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow)] cursor-pointer'
                  }`}
                >
                  {isSubmittingAbsen ? (
                    <Loader2
                      className="w-5 h-5 animate-spin motion-safe-spin shrink-0"
                      aria-hidden="true"
                    />
                  ) : hasClockedInToday ? (
                    <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                  ) : (
                    <LogIn className="w-5 h-5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {isSubmittingAbsen
                      ? datangStage === 'checking_location'
                        ? ABSEN_CHECKING_LOCATION_MESSAGE
                        : 'Menyimpan...'
                      : 'Absen Datang'}
                  </span>
                </button>

                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={isPulangButtonDisabled}
                    onClick={handleOpenPulangConfirm}
                    className={`w-full min-h-[48px] px-5 py-3 rounded-full text-[15px] font-extrabold tracking-wide flex items-center justify-center gap-2 transition-all motion-reduce:transition-none motion-reduce:transform-none duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#92400E] ${
                      isPulangButtonDisabled
                        ? 'bg-slate-100 text-slate-500 border-2 border-slate-300 cursor-not-allowed shadow-none'
                        : 'bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#78350F] border-2 border-[#D97706] shadow-[0_3px_0_rgba(180,83,9,0.22)] active:translate-y-[1px] active:shadow-none cursor-pointer'
                    }`}
                  >
                    {isSubmittingPulang ? (
                      <Loader2
                        className="w-5 h-5 animate-spin motion-safe-spin shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <LogOut className="w-5 h-5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {isSubmittingPulang
                        ? pulangStage === 'checking_location'
                          ? ABSEN_CHECKING_LOCATION_MESSAGE
                          : 'Menyimpan...'
                        : 'Absen Pulang'}
                    </span>
                  </button>

                  {!isCheckingAbsen && !hasAbsenCheckError && !hasClockedInToday && (
                    <p className="text-xs font-bold text-text-muted">
                      Absen datang dulu.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <dl className="mt-4 rounded-2xl border border-border-card bg-bg-page/65 px-4 py-3.5 space-y-2 text-left text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-xs font-bold text-text-muted">
                <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Email</span>
              </dt>
              <dd className="select-text font-semibold text-heading text-right break-all">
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

          <div className="mt-5">
            <button
              type="button"
              disabled={isLoggingOut}
              onClick={handleLogoutClick}
              className="w-full min-h-[48px] px-5 rounded-full bg-bg-page hover:bg-border-card/50 border-2 border-border-input text-heading text-[15px] font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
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

      {showPulangConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pulang-confirm-title"
          onClick={() => {
            if (!isSubmittingPulang) {
              setShowPulangConfirm(false);
            }
          }}
          className="fixed inset-0 z-50 bg-heading/45 backdrop-blur-xs flex items-center justify-center p-4 select-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-bg-surface rounded-[24px] border border-border-card p-6 text-left shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] border border-[#D97706]/30 text-[#92400E] flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="pulang-confirm-title"
                  className="text-base font-extrabold text-heading"
                >
                  Konfirmasi Absen Pulang
                </h2>
                <p className="mt-1.5 text-sm font-semibold text-text-muted leading-relaxed">
                  Absen pulang sekarang? Setelah disimpan, jam pulang tidak bisa diubah.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isSubmittingPulang}
                onClick={() => setShowPulangConfirm(false)}
                className="min-h-[44px] px-4 rounded-xl bg-bg-page hover:bg-border-card/60 border border-border-input text-sm font-extrabold text-heading cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSubmittingPulang}
                onClick={handleConfirmAbsenPulang}
                className="min-h-[44px] px-5 rounded-xl bg-[#FEF3C7] hover:bg-[#FDE68A] border-2 border-[#D97706] text-sm font-extrabold text-[#92400E] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#92400E]"
              >
                {isSubmittingPulang && (
                  <Loader2
                    className="w-4 h-4 animate-spin motion-safe-spin"
                    aria-hidden="true"
                  />
                )}
                <span>Ya, Absen Pulang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
