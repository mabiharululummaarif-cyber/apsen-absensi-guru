import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  ABSENSI_LOG_REASON_MAX_LENGTH,
  getAbsensiCorrectionLabel,
  validateAbsensiCorrectionReason,
  type AbsensiCorrectionType,
  type AbsensiLogRecord,
} from '../services/absensiHelpers';
import {
  buildDailyAbsensiRecap,
  clampWitaDateKey,
  correctTeacherAbsensi,
  formatWitaDateKeyToLongLabel,
  getTodayWitaDateKey,
  getYesterdayWitaDateKey,
  subscribeAbsensiCorrectionLogsByDate,
  subscribeDailyAbsensiByDate,
  type SudahAbsenRecapItem,
} from '../services/absensiRecap';
import { auth } from '../firebase';
import { formatFirestoreDateTime, type UserProfile } from '../services/userProfile';

interface AdminAbsensiRecapTabProps {
  adminUid: string;
  adminEmail: string;
  teachers: UserProfile[];
  isTeachersLoading: boolean;
  hasTeachersError?: boolean;
  isSessionActive?: boolean;
}

interface CorrectionToast {
  type: 'success' | 'error';
  text: string;
}

const ABSENSI_LOAD_ERROR_MESSAGE =
  'Data absensi belum bisa dimuat. Periksa internet lalu coba lagi.';
const CORRECTION_LOG_LOAD_ERROR_MESSAGE =
  'Riwayat koreksi belum bisa dimuat. Periksa internet lalu coba lagi.';
const CORRECTION_SAVE_ERROR_MESSAGE =
  'Koreksi belum tersimpan. Periksa internet lalu coba lagi.';

export default function AdminAbsensiRecapTab({
  adminUid,
  adminEmail,
  teachers,
  isTeachersLoading,
  hasTeachersError = false,
  isSessionActive = true,
}: AdminAbsensiRecapTabProps) {
  const [todayWita, setTodayWita] = useState(() => getTodayWitaDateKey());
  const [selectedDate, setSelectedDate] = useState(() => getTodayWitaDateKey());
  const [searchQuery, setSearchQuery] = useState('');

  const [absensiRecords, setAbsensiRecords] = useState<
    SudahAbsenRecapItem['record'][]
  >([]);
  const [isAbsensiLoading, setIsAbsensiLoading] = useState(true);
  const [hasAbsensiError, setHasAbsensiError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const [correctionLogs, setCorrectionLogs] = useState<AbsensiLogRecord[]>([]);
  const [isLogsLoading, setIsLogsLoading] = useState(true);
  const [hasLogsError, setHasLogsError] = useState(false);
  const [logsRetryCount, setLogsRetryCount] = useState(0);

  const [correctionTarget, setCorrectionTarget] =
    useState<SudahAbsenRecapItem | null>(null);
  const [correctionType, setCorrectionType] =
    useState<AbsensiCorrectionType>('hapus_jam_pulang');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionReasonError, setCorrectionReasonError] = useState('');
  const [isConfirmingCorrection, setIsConfirmingCorrection] = useState(false);
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);
  const [correctionSubmitError, setCorrectionSubmitError] = useState('');
  const isSubmittingCorrectionRef = useRef(false);

  const [toast, setToast] = useState<CorrectionToast | null>(null);

  const yesterdayWita = useMemo(
    () => getYesterdayWitaDateKey(todayWita),
    [todayWita],
  );

  // Perbarui batas "Hari ini" WITA jika halaman dibiarkan terbuka melewati tengah malam
  useEffect(() => {
    const timer = window.setInterval(() => {
      const latestToday = getTodayWitaDateKey();
      if (latestToday !== todayWita) {
        setTodayWita(latestToday);
        setSelectedDate((prev) =>
          prev === todayWita ? latestToday : clampWitaDateKey(prev, latestToday),
        );
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [todayWita]);

  // Hilangkan notifikasi sukses koreksi otomatis setelah ~5 detik
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Tutup dialog koreksi dengan tombol Escape bila tidak sedang menyimpan
  useEffect(() => {
    if (!correctionTarget || isSubmittingCorrection) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCorrectionTarget(null);
        setIsConfirmingCorrection(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [correctionTarget, isSubmittingCorrection]);

  // Ambil absensi harian dari Firestore (hanya where tanggal == selectedDate, limit 500)
  useEffect(() => {
    if (!isSessionActive) return;

    let isMounted = true;
    let hasResolved = false;

    setIsAbsensiLoading(true);
    setHasAbsensiError(false);

    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    const timeoutMs = isOffline ? 2000 : 12000;

    const timeoutId = window.setTimeout(() => {
      if (!isMounted || hasResolved) return;
      hasResolved = true;
      setHasAbsensiError(true);
      setIsAbsensiLoading(false);
    }, timeoutMs);

    const unsubscribe = subscribeDailyAbsensiByDate({
      tanggal: selectedDate,
      onData: (records) => {
        if (!isMounted) return;
        hasResolved = true;
        window.clearTimeout(timeoutId);
        setAbsensiRecords(records);
        setHasAbsensiError(false);
        setIsAbsensiLoading(false);
      },
      onError: () => {
        if (!isMounted || !auth.currentUser) return;
        hasResolved = true;
        window.clearTimeout(timeoutId);
        setHasAbsensiError(true);
        setIsAbsensiLoading(false);
      },
    });

    return () => {
      isMounted = false;
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, [selectedDate, retryCount, isSessionActive]);

  // Ambil riwayat koreksi absensi untuk tanggal yang dipilih
  useEffect(() => {
    if (!isSessionActive) return;

    let isMounted = true;
    let hasResolved = false;

    setIsLogsLoading(true);
    setHasLogsError(false);

    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    const timeoutMs = isOffline ? 2000 : 12000;

    const timeoutId = window.setTimeout(() => {
      if (!isMounted || hasResolved) return;
      hasResolved = true;
      setHasLogsError(true);
      setIsLogsLoading(false);
    }, timeoutMs);

    const unsubscribe = subscribeAbsensiCorrectionLogsByDate({
      tanggal: selectedDate,
      onData: (logs) => {
        if (!isMounted) return;
        hasResolved = true;
        window.clearTimeout(timeoutId);
        setCorrectionLogs(logs);
        setHasLogsError(false);
        setIsLogsLoading(false);
      },
      onError: () => {
        if (!isMounted || !auth.currentUser) return;
        hasResolved = true;
        window.clearTimeout(timeoutId);
        setHasLogsError(true);
        setIsLogsLoading(false);
      },
    });

    return () => {
      isMounted = false;
      window.clearTimeout(timeoutId);
      unsubscribe();
    };
  }, [selectedDate, logsRetryCount, isSessionActive]);

  const isSelectedDateToday = selectedDate === todayWita;

  const recap = useMemo(
    () =>
      buildDailyAbsensiRecap({
        records: absensiRecords,
        teachers,
        excludeUids: [adminUid],
        searchQuery,
        isToday: isSelectedDateToday,
      }),
    [absensiRecords, teachers, adminUid, searchQuery, isSelectedDateToday],
  );

  const selectedDateLabel = useMemo(
    () => formatWitaDateKeyToLongLabel(selectedDate),
    [selectedDate],
  );

  const handleRetry = () => {
    if (isAbsensiLoading) return;
    setHasAbsensiError(false);
    setIsAbsensiLoading(true);
    setRetryCount((prev) => prev + 1);
  };

  const handleRetryLogs = () => {
    if (isLogsLoading) return;
    setHasLogsError(false);
    setIsLogsLoading(true);
    setLogsRetryCount((prev) => prev + 1);
  };

  const handleDateInputChange = (rawValue: string) => {
    if (!rawValue) return;
    setSelectedDate(clampWitaDateKey(rawValue, todayWita));
  };

  const openCorrectionModal = (item: SudahAbsenRecapItem) => {
    const hasPulang = Boolean(item.record.waktuPulang);
    setCorrectionTarget(item);
    setCorrectionType(hasPulang ? 'hapus_jam_pulang' : 'hapus_absen');
    setCorrectionReason('');
    setCorrectionReasonError('');
    setCorrectionSubmitError('');
    setIsConfirmingCorrection(false);
  };

  const closeCorrectionModal = () => {
    if (isSubmittingCorrectionRef.current || isSubmittingCorrection) return;
    setCorrectionTarget(null);
    setCorrectionReason('');
    setCorrectionReasonError('');
    setCorrectionSubmitError('');
    setIsConfirmingCorrection(false);
  };

  const handleProceedCorrectionConfirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!correctionTarget || isSubmittingCorrection) return;

    if (
      correctionType === 'hapus_jam_pulang' &&
      !correctionTarget.record.waktuPulang
    ) {
      setCorrectionType('hapus_absen');
      return;
    }

    const reasonErr = validateAbsensiCorrectionReason(correctionReason);
    if (reasonErr) {
      setCorrectionReasonError(reasonErr);
      return;
    }

    setCorrectionReasonError('');
    setCorrectionSubmitError('');
    setIsConfirmingCorrection(true);
  };

  const handleSubmitCorrection = async () => {
    if (
      !correctionTarget ||
      isSubmittingCorrectionRef.current ||
      isSubmittingCorrection
    ) {
      return;
    }

    const reasonErr = validateAbsensiCorrectionReason(correctionReason);
    if (reasonErr) {
      setCorrectionReasonError(reasonErr);
      setIsConfirmingCorrection(false);
      return;
    }

    isSubmittingCorrectionRef.current = true;
    setIsSubmittingCorrection(true);
    setCorrectionSubmitError('');

    try {
      await correctTeacherAbsensi({
        record: correctionTarget.record,
        jenis: correctionType,
        alasan: correctionReason,
        adminUid,
        adminEmail,
      });

      const teacherName =
        correctionTarget.record.namaLengkap ||
        correctionTarget.record.email ||
        'Guru Terdaftar';

      setCorrectionTarget(null);
      setCorrectionReason('');
      setCorrectionReasonError('');
      setIsConfirmingCorrection(false);
      setToast({
        type: 'success',
        text: `Koreksi absensi ${teacherName} berhasil disimpan.`,
      });
    } catch {
      setCorrectionSubmitError(CORRECTION_SAVE_ERROR_MESSAGE);
      setIsConfirmingCorrection(false);
    } finally {
      isSubmittingCorrectionRef.current = false;
      setIsSubmittingCorrection(false);
    }
  };

  const isLoading = isAbsensiLoading || isTeachersLoading;
  const showError = hasAbsensiError || hasTeachersError;
  const normalizedSearch = searchQuery.trim();
  const isCompletelyEmpty =
    !isLoading &&
    !showError &&
    recap.summary.totalActiveTeachers === 0 &&
    recap.summary.totalRecordedCount === 0;

  return (
    <div className="space-y-5">
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-bold shadow-sm ${
            toast.type === 'success'
              ? 'bg-mint/70 border-emerald-200 text-on-mint'
              : 'bg-error-bg border-error-border text-error'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setToast(null)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Pemilih Tanggal & Pencarian */}
      <section
        aria-label="Filter tanggal dan pencarian rekap absensi"
        className="bg-bg-surface rounded-2xl border border-border-card p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-extrabold text-heading">
              Rekap Absensi Harian
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-text-muted flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span>{selectedDateLabel} · Waktu Indonesia Tengah (WITA)</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate(todayWita)}
              className={`h-10 px-3.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedDate === todayWita
                  ? 'bg-primary text-on-primary'
                  : 'bg-bg-page text-heading border border-border-input hover:bg-border-card/60'
              }`}
            >
              Hari ini
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayWita)}
              className={`h-10 px-3.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedDate === yesterdayWita
                  ? 'bg-primary text-on-primary'
                  : 'bg-bg-page text-heading border border-border-input hover:bg-border-card/60'
              }`}
            >
              Kemarin
            </button>

            <label className="inline-flex items-center gap-2">
              <span className="sr-only">Pilih tanggal absensi</span>
              <input
                type="date"
                aria-label="Pilih tanggal absensi"
                value={selectedDate}
                max={todayWita}
                onChange={(e) => handleDateInputChange(e.target.value)}
                className="h-10 px-3 rounded-xl border border-border-input bg-bg-page/60 text-xs sm:text-sm font-bold text-heading tabular-nums focus:outline-none focus:border-primary focus:bg-bg-surface"
              />
            </label>
          </div>
        </div>

        {/* Ringkasan & Kolom Pencarian */}
        <div className="space-y-3 pt-2 border-t border-border-card/80">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-emerald-200 bg-mint/45 px-3.5 py-2.5 flex items-center gap-2 min-w-0">
              <UserCheck
                className="w-4 h-4 text-on-mint shrink-0"
                aria-hidden="true"
              />
              <span className="text-xs sm:text-sm font-extrabold text-on-mint">
                Sudah absen:{' '}
                <span className="tabular-nums">
                  {isLoading ? '—' : recap.summary.activeAttendedCount} dari{' '}
                  {isLoading ? '—' : recap.summary.totalActiveTeachers}
                </span>{' '}
                guru aktif
              </span>
            </div>

            <div className="rounded-xl border border-border-card bg-bg-page/70 px-3.5 py-2.5 flex items-center gap-2 min-w-0">
              <UserX
                className="w-4 h-4 text-text-muted shrink-0"
                aria-hidden="true"
              />
              <span className="text-xs sm:text-sm font-extrabold text-heading">
                Belum absen:{' '}
                <span className="tabular-nums">
                  {isLoading ? '—' : recap.summary.belumAbsenCount}
                </span>
              </span>
            </div>

            <div className="rounded-xl border border-border-card bg-bg-page/70 px-3.5 py-2.5 flex items-center gap-2 min-w-0">
              <CheckCircle2
                className="w-4 h-4 text-primary shrink-0"
                aria-hidden="true"
              />
              <span className="text-xs sm:text-sm font-extrabold text-heading">
                Sudah pulang:{' '}
                <span className="tabular-nums">
                  {isLoading ? '—' : recap.summary.sudahPulangCount} dari{' '}
                  {isLoading ? '—' : recap.summary.totalRecordedCount}
                </span>{' '}
                yang sudah absen datang
              </span>
            </div>
          </div>

          <div className="relative w-full md:w-80">
            <Search
              className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama atau email guru..."
              aria-label="Cari nama atau email guru"
              className="w-full h-10 pl-10 pr-3 rounded-xl border border-border-input bg-bg-page/60 text-sm font-semibold text-heading placeholder:text-text-placeholder focus:outline-none focus:border-primary focus:bg-bg-surface"
            />
          </div>
        </div>
      </section>

      {/* Error State */}
      {showError && (
        <section
          role="alert"
          className="bg-bg-surface rounded-2xl border border-error-border p-6 text-center space-y-3"
        >
          <div className="w-11 h-11 rounded-xl bg-error-bg border border-error-border text-error flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold text-error">
            {ABSENSI_LOAD_ERROR_MESSAGE}
          </p>
          <button
            type="button"
            onClick={handleRetry}
            disabled={isAbsensiLoading}
            className="h-10 px-4 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Coba lagi</span>
          </button>
        </section>
      )}

      {/* Loading State */}
      {!showError && isLoading && (
        <section className="bg-bg-surface rounded-2xl border border-border-card py-14 px-4 flex flex-col items-center justify-center gap-3 text-text-muted">
          <Loader2
            className="w-6 h-6 animate-spin motion-safe-spin text-primary"
            aria-hidden="true"
          />
          <p className="text-sm font-bold">Memuat data absensi harian...</p>
        </section>
      )}

      {/* Empty State Global */}
      {isCompletelyEmpty && (
        <section className="bg-bg-surface rounded-2xl border border-border-card py-12 px-4 text-center space-y-2">
          <CalendarCheck
            className="w-9 h-9 text-text-muted mx-auto"
            aria-hidden="true"
          />
          <h3 className="text-base font-extrabold text-heading">
            Belum ada data absensi pada tanggal ini
          </h3>
          <p className="text-sm font-semibold text-text-muted max-w-md mx-auto">
            Catatan kehadiran guru akan muncul di sini setelah guru berstatus aktif melakukan absen datang.
          </p>
        </section>
      )}

      {/* Daftar Sudah Absen Datang & Belum Absen */}
      {!showError && !isLoading && !isCompletelyEmpty && (
        <div className="space-y-5">
          {/* 1. Sudah absen datang */}
          <section
            aria-labelledby="sudah-absen-heading"
            className="bg-bg-surface rounded-2xl border border-border-card p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3
                  id="sudah-absen-heading"
                  className="text-base font-extrabold text-heading flex items-center gap-2"
                >
                  <Clock className="w-4 h-4 text-on-mint" aria-hidden="true" />
                  <span>
                    Sudah absen datang ({recap.filteredSudahAbsen.length})
                  </span>
                </h3>
                <p className="text-xs font-semibold text-text-muted">
                  Diurutkan dari waktu datang paling awal
                  {recap.summary.extraNonActiveCount > 0 &&
                    ` · Termasuk ${recap.summary.extraNonActiveCount} catatan dari akun nonaktif/dihapus`}
                </p>
              </div>
            </div>

            {recap.filteredSudahAbsen.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-xl border border-dashed border-border-input bg-bg-page/45">
                <CalendarCheck
                  className="w-7 h-7 text-text-muted mx-auto"
                  aria-hidden="true"
                />
                <p className="mt-2.5 text-sm font-extrabold text-heading">
                  {normalizedSearch
                    ? 'Tidak ada guru yang cocok dengan pencarian'
                    : 'Belum ada guru yang absen datang pada tanggal ini'}
                </p>
                <p className="mt-1 text-xs sm:text-sm font-semibold text-text-muted">
                  {normalizedSearch
                    ? 'Coba ubah kata kunci nama atau email.'
                    : 'Daftar akan terisi otomatis saat guru melakukan absen datang.'}
                </p>
              </div>
            ) : (
              <>
                {/* Tabel Desktop */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border-card text-xs font-extrabold uppercase tracking-wider text-text-muted">
                        <th className="py-2.5 pr-4">Nama Lengkap</th>
                        <th className="py-2.5 px-4">Email</th>
                        <th className="py-2.5 px-4 text-right">Jam Datang</th>
                        <th className="py-2.5 px-4 text-right">Pulang</th>
                        <th className="py-2.5 pl-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-card/80 text-sm">
                      {recap.filteredSudahAbsen.map((item) => {
                        const {
                          record,
                          jamDatangLabel,
                          jamPulangLabel,
                          pulangStatus,
                          isDeletedAccount,
                          isInactiveAccount,
                        } = item;
                        return (
                          <tr
                            key={record.id}
                            className="hover:bg-bg-page/55 transition-colors"
                          >
                            <td className="py-3 pr-4 font-extrabold text-heading">
                              <span>
                                {record.namaLengkap ||
                                  record.email ||
                                  'Guru Terdaftar'}
                              </span>
                              {(isDeletedAccount || isInactiveAccount) && (
                                <span className="ml-2 text-xs font-semibold text-text-muted">
                                  ·{' '}
                                  {isDeletedAccount
                                    ? 'Akun dihapus'
                                    : 'Akun nonaktif'}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs sm:text-sm font-semibold text-text-muted break-all">
                              {record.email}
                            </td>
                            <td className="py-3 px-4 text-right font-extrabold text-on-mint tabular-nums whitespace-nowrap">
                              {jamDatangLabel}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {pulangStatus === 'clocked_out' ? (
                                <span className="font-extrabold text-heading tabular-nums">
                                  {jamPulangLabel}
                                </span>
                              ) : pulangStatus === 'pending_today' ? (
                                <span className="inline-flex items-center justify-end gap-1.5 text-xs sm:text-sm font-semibold text-slate-500">
                                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>Belum pulang</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center justify-end gap-1.5 text-xs sm:text-sm font-bold text-amber-800">
                                  <AlertTriangle
                                    className="w-3.5 h-3.5 shrink-0 text-amber-700"
                                    aria-hidden="true"
                                  />
                                  <span>Tidak absen pulang</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3 pl-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openCorrectionModal(item)}
                                className="min-h-[38px] px-3 rounded-xl bg-bg-page hover:bg-border-card/60 border border-border-input text-xs font-extrabold text-heading inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Koreksi</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Kartu Mobile */}
                <div className="md:hidden space-y-2.5">
                  {recap.filteredSudahAbsen.map((item) => {
                    const {
                      record,
                      jamDatangLabel,
                      jamPulangLabel,
                      pulangStatus,
                      isDeletedAccount,
                      isInactiveAccount,
                    } = item;
                    return (
                      <article
                        key={record.id}
                        className="rounded-xl border border-border-card bg-bg-page/50 p-3.5 space-y-2.5"
                      >
                        <div>
                          <h4 className="text-sm font-extrabold text-heading leading-snug">
                            {record.namaLengkap ||
                              record.email ||
                              'Guru Terdaftar'}
                          </h4>
                          <p className="text-xs font-semibold text-text-muted break-all">
                            {record.email}
                            {(isDeletedAccount || isInactiveAccount) && (
                              <span>
                                {' · '}
                                {isDeletedAccount
                                  ? 'Akun dihapus'
                                  : 'Akun nonaktif'}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-border-card/70 grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="block font-bold text-text-muted">
                              Datang
                            </span>
                            <span className="font-extrabold text-on-mint tabular-nums">
                              {jamDatangLabel}
                            </span>
                          </div>
                          <div>
                            <span className="block font-bold text-text-muted">
                              Pulang
                            </span>
                            {pulangStatus === 'clocked_out' ? (
                              <span className="font-extrabold text-heading tabular-nums">
                                {jamPulangLabel}
                              </span>
                            ) : pulangStatus === 'pending_today' ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
                                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Belum pulang</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-bold text-amber-800">
                                <AlertTriangle
                                  className="w-3.5 h-3.5 shrink-0 text-amber-700"
                                  aria-hidden="true"
                                />
                                <span>Tidak absen pulang</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => openCorrectionModal(item)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-bg-surface hover:bg-border-card/50 border border-border-input text-xs font-extrabold text-heading inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Koreksi</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          {/* 2. Belum absen */}
          <section
            aria-labelledby="belum-absen-heading"
            className="bg-bg-surface rounded-2xl border border-border-card p-4 sm:p-5 space-y-4"
          >
            <div>
              <h3
                id="belum-absen-heading"
                className="text-base font-extrabold text-heading flex items-center gap-2"
              >
                <UserX className="w-4 h-4 text-text-muted" aria-hidden="true" />
                <span>Belum absen ({recap.filteredBelumAbsen.length})</span>
              </h3>
              <p className="text-xs font-semibold text-text-muted">
                Guru berstatus aktif yang belum mencatat absen pada tanggal ini, diurutkan menurut nama
              </p>
            </div>

            {recap.filteredBelumAbsen.length === 0 ? (
              <div className="py-8 px-4 text-center rounded-xl border border-dashed border-border-input bg-bg-page/45">
                <p className="text-sm font-extrabold text-heading">
                  {normalizedSearch
                    ? 'Tidak ada guru yang cocok dengan pencarian'
                    : recap.summary.totalActiveTeachers === 0
                      ? 'Belum ada guru berstatus aktif'
                      : 'Semua guru aktif sudah absen datang pada tanggal ini'}
                </p>
              </div>
            ) : (
              <>
                {/* Tabel Desktop */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border-card text-xs font-extrabold uppercase tracking-wider text-text-muted">
                        <th className="py-2.5 pr-4">Nama Lengkap</th>
                        <th className="py-2.5 pl-4">Email</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-card/80 text-sm">
                      {recap.filteredBelumAbsen.map((teacher) => (
                        <tr
                          key={teacher.docId ?? teacher.uid}
                          className="hover:bg-bg-page/55 transition-colors"
                        >
                          <td className="py-3 pr-4 font-extrabold text-heading">
                            {teacher.namaLengkap ||
                              teacher.email ||
                              'Guru Terdaftar'}
                          </td>
                          <td className="py-3 pl-4 text-xs sm:text-sm font-semibold text-text-muted break-all">
                            {teacher.email}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Kartu Mobile */}
                <div className="md:hidden space-y-2.5">
                  {recap.filteredBelumAbsen.map((teacher) => (
                    <article
                      key={teacher.docId ?? teacher.uid}
                      className="rounded-xl border border-border-card bg-bg-page/50 p-3.5 space-y-1"
                    >
                      <h4 className="text-sm font-extrabold text-heading leading-snug">
                        {teacher.namaLengkap ||
                          teacher.email ||
                          'Guru Terdaftar'}
                      </h4>
                      <p className="text-xs font-semibold text-text-muted break-all">
                        {teacher.email}
                      </p>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* 3. Riwayat Koreksi (Hanya Baca) untuk tanggal terpilih */}
      {!showError && (
        <section
          aria-labelledby="riwayat-koreksi-heading"
          className="bg-bg-surface rounded-2xl border border-border-card p-4 sm:p-5 space-y-4"
        >
          <div>
            <h3
              id="riwayat-koreksi-heading"
              className="text-base font-extrabold text-heading flex items-center gap-2"
            >
              <History className="w-4 h-4 text-primary" aria-hidden="true" />
              <span>Riwayat Koreksi ({correctionLogs.length})</span>
            </h3>
            <p className="text-xs font-semibold text-text-muted">
              Catatan permanen koreksi absensi pada {selectedDateLabel} (hanya baca)
            </p>
          </div>

          {hasLogsError ? (
            <div
              role="alert"
              className="rounded-xl border border-error-border bg-error-bg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <p className="text-xs sm:text-sm font-semibold text-error flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{CORRECTION_LOG_LOAD_ERROR_MESSAGE}</span>
              </p>
              <button
                type="button"
                onClick={handleRetryLogs}
                disabled={isLogsLoading}
                className="min-h-[40px] px-3.5 rounded-xl border border-error-border bg-bg-surface text-xs font-extrabold text-heading inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Coba lagi</span>
              </button>
            </div>
          ) : isLogsLoading ? (
            <div className="py-8 flex items-center justify-center gap-2.5 text-text-muted">
              <Loader2
                className="w-4 h-4 animate-spin motion-safe-spin text-primary"
                aria-hidden="true"
              />
              <span className="text-xs sm:text-sm font-bold">
                Memuat riwayat koreksi...
              </span>
            </div>
          ) : correctionLogs.length === 0 ? (
            <div className="py-7 px-4 text-center rounded-xl border border-dashed border-border-input bg-bg-page/45">
              <p className="text-xs sm:text-sm font-bold text-text-muted">
                Belum ada riwayat koreksi pada tanggal ini.
              </p>
            </div>
          ) : (
            <>
              {/* Tabel Desktop */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border-card text-xs font-extrabold uppercase tracking-wider text-text-muted">
                      <th className="py-2.5 pr-4">Waktu Koreksi (WITA)</th>
                      <th className="py-2.5 px-4">Nama Guru</th>
                      <th className="py-2.5 px-4">Jenis Koreksi</th>
                      <th className="py-2.5 px-4">Alasan</th>
                      <th className="py-2.5 pl-4">Email Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-card/80 text-sm">
                    {correctionLogs.map((entry) => (
                      <tr key={entry.id} className="align-top">
                        <td className="py-3 pr-4 text-xs font-semibold text-text-muted tabular-nums whitespace-nowrap">
                          {formatFirestoreDateTime(entry.dikoreksiPada)}
                        </td>
                        <td className="py-3 px-4 font-extrabold text-heading">
                          {entry.targetName || entry.targetEmail}
                        </td>
                        <td className="py-3 px-4 text-xs font-extrabold text-heading whitespace-nowrap">
                          {getAbsensiCorrectionLabel(entry.jenis)}
                        </td>
                        <td className="py-3 px-4 text-xs sm:text-sm font-semibold text-heading max-w-xs break-words">
                          {entry.alasan}
                        </td>
                        <td className="py-3 pl-4 text-xs font-semibold text-text-muted break-all">
                          {entry.dikoreksiOlehEmail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Kartu Mobile */}
              <div className="md:hidden space-y-2.5">
                {correctionLogs.map((entry) => (
                  <article
                    key={entry.id}
                    className="rounded-xl border border-border-card bg-bg-page/50 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-extrabold text-heading">
                        {entry.targetName || entry.targetEmail}
                      </h4>
                      <span className="text-xs font-extrabold text-primary whitespace-nowrap">
                        {getAbsensiCorrectionLabel(entry.jenis)}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-heading">
                      Alasan: {entry.alasan}
                    </p>
                    <p className="text-xs font-semibold text-text-muted tabular-nums">
                      Waktu: {formatFirestoreDateTime(entry.dikoreksiPada)}
                    </p>
                    <p className="text-xs font-semibold text-text-muted break-all">
                      Admin: {entry.dikoreksiOlehEmail}
                    </p>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* Modal Koreksi Absensi */}
      {correctionTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="koreksi-dialog-title"
          onClick={closeCorrectionModal}
          className="fixed inset-0 z-50 bg-heading/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-bg-surface rounded-[24px] border border-border-card p-5 sm:p-6 text-left shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="koreksi-dialog-title"
                  className="text-base sm:text-lg font-extrabold text-heading"
                >
                  Koreksi Absensi Guru
                </h2>
                <p className="text-xs font-semibold text-text-muted">
                  Tindakan ini mengubah data absensi guru dan mencatat log permanen.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup jendela koreksi"
                disabled={isSubmittingCorrection}
                onClick={closeCorrectionModal}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-bg-page text-text-muted cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Detail Guru & Jam */}
            <dl className="rounded-xl border border-border-card bg-bg-page/65 p-3.5 space-y-1.5 text-xs sm:text-sm">
              <div className="flex items-start justify-between gap-2">
                <dt className="font-bold text-text-muted">Nama Guru</dt>
                <dd className="font-extrabold text-heading text-right">
                  {correctionTarget.record.namaLengkap ||
                    correctionTarget.record.email}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-2">
                <dt className="font-bold text-text-muted">Tanggal</dt>
                <dd className="font-bold text-heading text-right">
                  {formatWitaDateKeyToLongLabel(correctionTarget.record.tanggal)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-2">
                <dt className="font-bold text-text-muted">Jam Datang</dt>
                <dd className="font-extrabold text-on-mint tabular-nums text-right">
                  {correctionTarget.jamDatangLabel}
                </dd>
              </div>
              {correctionTarget.pulangStatus === 'clocked_out' &&
                correctionTarget.jamPulangLabel && (
                  <div className="flex items-start justify-between gap-2">
                    <dt className="font-bold text-text-muted">Jam Pulang</dt>
                    <dd className="font-extrabold text-heading tabular-nums text-right">
                      {correctionTarget.jamPulangLabel}
                    </dd>
                  </div>
                )}
            </dl>

            {correctionSubmitError && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-error-border bg-error-bg px-3 py-2.5 text-xs sm:text-sm font-semibold text-error"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{correctionSubmitError}</span>
              </p>
            )}

            {!isConfirmingCorrection ? (
              <form onSubmit={handleProceedCorrectionConfirm} className="space-y-4">
                <fieldset className="space-y-2">
                  <legend className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
                    Pilih Jenis Koreksi
                  </legend>

                  <label
                    className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                      correctionTarget.record.waktuPulang
                        ? correctionType === 'hapus_jam_pulang'
                          ? 'border-primary bg-bg-page cursor-pointer'
                          : 'border-border-card bg-bg-surface hover:bg-bg-page/60 cursor-pointer'
                        : 'border-border-card bg-slate-50 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="radio"
                      name="jenis-koreksi"
                      value="hapus_jam_pulang"
                      checked={correctionType === 'hapus_jam_pulang'}
                      disabled={
                        !correctionTarget.record.waktuPulang ||
                        isSubmittingCorrection
                      }
                      onChange={() => setCorrectionType('hapus_jam_pulang')}
                      className="mt-0.5"
                    />
                    <div className="space-y-0.5">
                      <span className="block text-sm font-extrabold text-heading">
                        Hapus jam pulang
                      </span>
                      <span className="block text-xs font-semibold text-text-muted">
                        {correctionTarget.record.waktuPulang
                          ? 'Menghapus field jam pulang. Guru dapat absen pulang lagi hari itu.'
                          : 'Belum ada jam pulang yang tercatat.'}
                      </span>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3 rounded-xl border p-3 transition-colors cursor-pointer ${
                      correctionType === 'hapus_absen'
                        ? 'border-error bg-error-bg/40'
                        : 'border-border-card bg-bg-surface hover:bg-bg-page/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="jenis-koreksi"
                      value="hapus_absen"
                      checked={correctionType === 'hapus_absen'}
                      disabled={isSubmittingCorrection}
                      onChange={() => setCorrectionType('hapus_absen')}
                      className="mt-0.5"
                    />
                    <div className="space-y-0.5">
                      <span className="block text-sm font-extrabold text-heading">
                        Hapus absen hari ini
                      </span>
                      <span className="block text-xs font-semibold text-text-muted">
                        Menghapus seluruh dokumen absen pada tanggal tersebut. Guru dapat absen datang lagi bila tanggalnya masih hari ini.
                      </span>
                    </div>
                  </label>
                </fieldset>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="koreksi-alasan-input"
                      className="text-xs font-extrabold text-heading"
                    >
                      Alasan (wajib diisi)
                    </label>
                    <span className="text-[11px] font-bold text-text-muted tabular-nums">
                      {correctionReason.trim().length}/{ABSENSI_LOG_REASON_MAX_LENGTH}
                    </span>
                  </div>
                  <textarea
                    id="koreksi-alasan-input"
                    rows={3}
                    maxLength={ABSENSI_LOG_REASON_MAX_LENGTH}
                    disabled={isSubmittingCorrection}
                    value={correctionReason}
                    onChange={(e) => {
                      setCorrectionReason(e.target.value);
                      if (correctionReasonError) setCorrectionReasonError('');
                      if (correctionSubmitError) setCorrectionSubmitError('');
                    }}
                    placeholder="Contoh: Salah tekan absen pulang lebih awal, perlu diulang."
                    className="w-full rounded-xl border border-border-input bg-bg-page/50 px-3 py-2.5 text-sm font-semibold text-heading placeholder:text-text-placeholder focus:outline-none focus:border-primary focus:bg-bg-surface"
                  />
                  {correctionReasonError && (
                    <p className="text-xs font-bold text-error">
                      {correctionReasonError}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isSubmittingCorrection}
                    onClick={closeCorrectionModal}
                    className="min-h-[44px] px-4 rounded-xl bg-bg-page hover:bg-border-card/60 border border-border-input text-sm font-extrabold text-heading cursor-pointer disabled:opacity-60"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingCorrection}
                    className="min-h-[44px] px-5 rounded-xl bg-primary hover:bg-primary-hover text-sm font-extrabold text-on-primary cursor-pointer disabled:opacity-60"
                  >
                    Simpan Koreksi
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-amber-300 bg-[#FEF3C7] p-3.5 text-xs sm:text-sm font-bold text-[#92400E] flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-5 h-5 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p>
                      Koreksi ini permanen dan akan tercatat dengan nama admin dan alasannya. Lanjutkan?
                    </p>
                    <p className="text-xs font-semibold">
                      Jenis: {getAbsensiCorrectionLabel(correctionType)} · Alasan:{' '}
                      {correctionReason.trim()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isSubmittingCorrection}
                    onClick={() => setIsConfirmingCorrection(false)}
                    className="min-h-[44px] px-4 rounded-xl bg-bg-page hover:bg-border-card/60 border border-border-input text-sm font-extrabold text-heading cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingCorrection}
                    onClick={handleSubmitCorrection}
                    className="min-h-[44px] px-5 rounded-xl bg-error hover:bg-red-800 text-sm font-extrabold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isSubmittingCorrection && (
                      <Loader2
                        className="w-4 h-4 animate-spin motion-safe-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {isSubmittingCorrection ? 'Menyimpan...' : 'Simpan Koreksi'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
