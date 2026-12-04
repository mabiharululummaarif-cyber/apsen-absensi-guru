import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { AbsenDatangRecord } from '../services/absensiHelpers';
import {
  buildDailyAbsensiRecap,
  clampWitaDateKey,
  formatWitaDateKeyToLongLabel,
  getTodayWitaDateKey,
  getYesterdayWitaDateKey,
  subscribeDailyAbsensiByDate,
} from '../services/absensiRecap';
import type { UserProfile } from '../services/userProfile';

interface AdminAbsensiRecapTabProps {
  adminUid: string;
  teachers: UserProfile[];
  isTeachersLoading: boolean;
  hasTeachersError?: boolean;
}

const ABSENSI_LOAD_ERROR_MESSAGE =
  'Data absensi belum bisa dimuat. Periksa internet lalu coba lagi.';

export default function AdminAbsensiRecapTab({
  adminUid,
  teachers,
  isTeachersLoading,
  hasTeachersError = false,
}: AdminAbsensiRecapTabProps) {
  const [todayWita, setTodayWita] = useState(() => getTodayWitaDateKey());
  const [selectedDate, setSelectedDate] = useState(() => getTodayWitaDateKey());
  const [searchQuery, setSearchQuery] = useState('');

  const [absensiRecords, setAbsensiRecords] = useState<AbsenDatangRecord[]>([]);
  const [isAbsensiLoading, setIsAbsensiLoading] = useState(true);
  const [hasAbsensiError, setHasAbsensiError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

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

  // Ambil absensi harian dari Firestore (hanya where tanggal == selectedDate, limit 500)
  useEffect(() => {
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
        if (!isMounted) return;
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
  }, [selectedDate, retryCount]);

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

  const handleDateInputChange = (rawValue: string) => {
    if (!rawValue) return;
    setSelectedDate(clampWitaDateKey(rawValue, todayWita));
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
                        <th className="py-2.5 pl-4 text-right">Pulang</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-card/80 text-sm">
                      {recap.filteredSudahAbsen.map(
                        ({
                          record,
                          jamDatangLabel,
                          jamPulangLabel,
                          pulangStatus,
                          isDeletedAccount,
                          isInactiveAccount,
                        }) => (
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
                            <td className="py-3 pl-4 text-right whitespace-nowrap">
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
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Kartu Mobile */}
                <div className="md:hidden space-y-2.5">
                  {recap.filteredSudahAbsen.map(
                    ({
                      record,
                      jamDatangLabel,
                      jamPulangLabel,
                      pulangStatus,
                      isDeletedAccount,
                      isInactiveAccount,
                    }) => (
                      <article
                        key={record.id}
                        className="rounded-xl border border-border-card bg-bg-page/50 p-3.5 space-y-2"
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
                      </article>
                    ),
                  )}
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
    </div>
  );
}
