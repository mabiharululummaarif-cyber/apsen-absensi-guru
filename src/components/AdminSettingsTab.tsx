import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  DEFAULT_RADIUS_METER,
  MAX_GPS_ACCURACY_METER,
  MAX_RADIUS_METER,
  MIN_RADIUS_METER,
  POOR_GPS_ACCURACY_WARNING,
  SCHOOL_LOCATION_CONFIRMATION_MESSAGE,
  buildGoogleMapsLocationUrl,
  formatAccuracyMeters,
  formatCoordinate6,
  formatWitaDateTimeLabel,
  isGpsAccuracyAcceptable,
  parseRadiusMeterInput,
  requestCurrentSchoolGpsLocation,
  saveSchoolLocation,
  subscribeSchoolLocation,
  validateSchoolRadius,
  type CapturedGpsPosition,
  type SchoolLocationRecord,
} from '../services/schoolLocation';

interface AdminSettingsTabProps {
  adminUid: string;
  adminEmail: string;
  isSessionActive?: boolean;
}

interface SettingsNotification {
  type: 'success' | 'error';
  text: string;
}

const LOCATION_LOAD_ERROR_MESSAGE =
  'Data lokasi sekolah belum bisa dimuat. Periksa internet lalu coba lagi.';
const LOCATION_SAVE_ERROR_MESSAGE =
  'Lokasi sekolah belum tersimpan. Periksa internet lalu coba lagi.';
const NOTIFICATION_AUTO_DISMISS_MS = 5000;

export default function AdminSettingsTab({
  adminUid,
  adminEmail,
  isSessionActive = true,
}: AdminSettingsTabProps) {
  const [savedLocation, setSavedLocation] =
    useState<SchoolLocationRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const [capturedPosition, setCapturedPosition] =
    useState<CapturedGpsPosition | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState('');

  const [radiusInput, setRadiusInput] = useState(String(DEFAULT_RADIUS_METER));
  const [radiusError, setRadiusError] = useState('');
  const hasEditedRadiusRef = useRef(false);

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const isLocatingRef = useRef(false);

  const [notification, setNotification] = useState<SettingsNotification | null>(
    null,
  );

  // Hilangkan notifikasi sukses/gagal otomatis setelah ~5 detik
  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(
      () => setNotification(null),
      NOTIFICATION_AUTO_DISMISS_MS,
    );
    return () => window.clearTimeout(timer);
  }, [notification]);

  // Tutup dialog konfirmasi dengan Escape saat tidak sedang menyimpan
  useEffect(() => {
    if (!isConfirmOpen || isSaving) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isConfirmOpen, isSaving]);

  // Langganan realtime satu dokumen pengaturan/lokasiSekolah
  useEffect(() => {
    if (!isSessionActive) return;

    let isMounted = true;
    setIsLoading(true);
    setHasLoadError(false);

    const unsubscribe = subscribeSchoolLocation({
      onData: (record) => {
        if (!isMounted) return;
        setSavedLocation(record);
        if (record && !hasEditedRadiusRef.current) {
          setRadiusInput(String(record.radiusMeter));
        }
        setIsLoading(false);
        setHasLoadError(false);
      },
      onError: () => {
        if (!isMounted || !auth.currentUser) return;
        setIsLoading(false);
        setHasLoadError(true);
      },
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [retryCount, isSessionActive]);

  const parsedRadius = parseRadiusMeterInput(radiusInput);
  const currentRadiusValidationError =
    parsedRadius === null
      ? 'Radius wajib diisi dengan angka yang valid.'
      : validateSchoolRadius(parsedRadius);

  const hasCapturedPoorAccuracy =
    capturedPosition !== null &&
    !isGpsAccuracyAcceptable(capturedPosition.accuracyMeter);

  const activeTargetCoords =
    capturedPosition && isGpsAccuracyAcceptable(capturedPosition.accuracyMeter)
      ? { lat: capturedPosition.lat, lng: capturedPosition.lng }
      : capturedPosition === null && savedLocation
        ? { lat: savedLocation.lat, lng: savedLocation.lng }
        : null;

  const canSave =
    !isLoading &&
    !isLocating &&
    !isSaving &&
    !hasCapturedPoorAccuracy &&
    activeTargetCoords !== null &&
    currentRadiusValidationError === '';

  const handleCaptureCurrentLocation = async () => {
    if (isLocatingRef.current || isSavingRef.current) return;

    isLocatingRef.current = true;
    setIsLocating(true);
    setGeoError('');
    setNotification(null);

    try {
      const position = await requestCurrentSchoolGpsLocation();
      setCapturedPosition(position);
    } catch (error) {
      setGeoError(
        error instanceof Error && error.message
          ? error.message
          : 'Lokasi belum bisa diambil saat ini. Pastikan layanan lokasi perangkat aktif lalu coba lagi.',
      );
    } finally {
      isLocatingRef.current = false;
      setIsLocating(false);
    }
  };

  const handleRadiusChange = (value: string) => {
    hasEditedRadiusRef.current = true;
    setRadiusInput(value);
    setRadiusError('');
    setNotification(null);
  };

  const handleRequestSaveConfirmation = (event: FormEvent) => {
    event.preventDefault();
    if (isSavingRef.current || isLocatingRef.current) return;

    setNotification(null);

    if (hasCapturedPoorAccuracy) {
      return;
    }

    if (!activeTargetCoords) {
      setGeoError(
        'Ambil lokasi saat ini terlebih dahulu dengan tombol "Gunakan lokasi saya sekarang".',
      );
      return;
    }

    if (currentRadiusValidationError) {
      setRadiusError(currentRadiusValidationError);
      return;
    }

    setRadiusError('');
    setIsConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    if (isSavingRef.current || !activeTargetCoords || parsedRadius === null) {
      return;
    }
    if (hasCapturedPoorAccuracy || currentRadiusValidationError) {
      setIsConfirmOpen(false);
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);
    setNotification(null);

    try {
      await saveSchoolLocation({
        lat: activeTargetCoords.lat,
        lng: activeTargetCoords.lng,
        radiusMeter: parsedRadius,
        adminUid,
        adminEmail,
        capturedAccuracyMeter: capturedPosition?.accuracyMeter,
      });

      hasEditedRadiusRef.current = false;
      setCapturedPosition(null);
      setGeoError('');
      setRadiusError('');
      setIsConfirmOpen(false);
      setNotification({
        type: 'success',
        text: 'Lokasi sekolah berhasil disimpan.',
      });
    } catch {
      setIsConfirmOpen(false);
      setNotification({
        type: 'error',
        text: LOCATION_SAVE_ERROR_MESSAGE,
      });
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {notification && (
        <div
          role={notification.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-bold shadow-sm ${
            notification.type === 'success'
              ? 'bg-mint/70 border-emerald-200 text-on-mint'
              : 'bg-error-bg border-error-border text-error'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            )}
            <span>{notification.text}</span>
          </div>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setNotification(null)}
            className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Satu Kartu Lokasi Sekolah */}
      <section
        aria-labelledby="school-location-heading"
        className="bg-bg-surface rounded-2xl border border-border-card p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-bg-page border border-border-card flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5 text-primary" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="school-location-heading"
              className="text-base sm:text-lg font-extrabold text-heading"
            >
              Lokasi Sekolah
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-text-muted mt-0.5">
              Tetapkan titik koordinat dan radius lokasi sekolah sebagai acuan
              area absensi guru.
            </p>
          </div>
        </div>

        {/* Status Lokasi Saat Ini */}
        {isLoading ? (
          <div className="rounded-xl border border-border-card bg-bg-page/60 px-4 py-6 flex items-center gap-3">
            <Loader2
              className="w-5 h-5 text-primary motion-safe-spin shrink-0"
              aria-hidden="true"
            />
            <span className="text-sm font-bold text-text-muted">
              Memuat pengaturan lokasi sekolah...
            </span>
          </div>
        ) : hasLoadError ? (
          <div
            role="alert"
            className="rounded-xl border border-error-border bg-error-bg px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-error text-sm font-bold">
              <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{LOCATION_LOAD_ERROR_MESSAGE}</span>
            </div>
            <button
              type="button"
              onClick={() => setRetryCount((prev) => prev + 1)}
              className="min-h-[44px] px-4 rounded-xl border border-error-border bg-bg-surface text-error text-xs font-extrabold inline-flex items-center justify-center gap-1.5 hover:bg-error-bg/60 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Coba lagi</span>
            </button>
          </div>
        ) : savedLocation === null ? (
          <div className="rounded-xl border border-dashed border-border-input bg-bg-page/60 px-4 py-4">
            <p className="text-sm font-bold text-text-muted">
              Lokasi sekolah belum diatur.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border-card bg-bg-page/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
                Lokasi Sekolah Tersimpan
              </span>
              <a
                href={buildGoogleMapsLocationUrl(
                  savedLocation.lat,
                  savedLocation.lng,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-border-card bg-bg-surface text-primary hover:text-primary-hover text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors motion-reduce:transition-none"
              >
                <span>Lihat di Google Maps</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-bg-surface border border-border-card px-3.5 py-2.5">
                <dt className="text-xs font-bold text-text-muted">
                  Koordinat (Lintang, Bujur)
                </dt>
                <dd className="mt-0.5 font-extrabold text-heading tabular-nums select-text">
                  {formatCoordinate6(savedLocation.lat)},{' '}
                  {formatCoordinate6(savedLocation.lng)}
                </dd>
              </div>
              <div className="rounded-lg bg-bg-surface border border-border-card px-3.5 py-2.5">
                <dt className="text-xs font-bold text-text-muted">Radius</dt>
                <dd className="mt-0.5 font-extrabold text-heading tabular-nums">
                  {savedLocation.radiusMeter} meter
                </dd>
              </div>
              <div className="rounded-lg bg-bg-surface border border-border-card px-3.5 py-2.5">
                <dt className="text-xs font-bold text-text-muted">
                  Diatur oleh
                </dt>
                <dd className="mt-0.5 font-bold text-heading break-all select-text">
                  {savedLocation.diaturOlehEmail || '-'}
                </dd>
              </div>
              <div className="rounded-lg bg-bg-surface border border-border-card px-3.5 py-2.5">
                <dt className="text-xs font-bold text-text-muted">
                  Terakhir Diatur (WITA)
                </dt>
                <dd className="mt-0.5 font-bold text-heading tabular-nums">
                  {formatWitaDateTimeLabel(savedLocation.diaturPada)}
                </dd>
              </div>
            </dl>
          </div>
        )}

        {/* Form Pengaturan Lokasi & Radius */}
        <form onSubmit={handleRequestSaveConfirmation} className="space-y-4">
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="button"
                onClick={handleCaptureCurrentLocation}
                disabled={isLocating || isSaving}
                className="min-h-[44px] px-4 rounded-xl border border-primary/30 bg-bg-page hover:bg-primary/10 text-primary text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {isLocating ? (
                  <>
                    <Loader2
                      className="w-4 h-4 motion-safe-spin"
                      aria-hidden="true"
                    />
                    <span>Mengambil lokasi...</span>
                  </>
                ) : (
                  <>
                    <Navigation className="w-4 h-4" aria-hidden="true" />
                    <span>Gunakan lokasi saya sekarang</span>
                  </>
                )}
              </button>
              <p className="text-xs font-semibold text-text-muted">
                Gunakan di area sekolah agar akurasi GPS maksimal{' '}
                {MAX_GPS_ACCURACY_METER} meter.
              </p>
            </div>

            {geoError && (
              <div
                role="alert"
                className="rounded-xl border border-error-border bg-error-bg px-4 py-3 text-xs sm:text-sm font-bold text-error flex items-start gap-2.5"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{geoError}</span>
              </div>
            )}

            {capturedPosition && (
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  hasCapturedPoorAccuracy
                    ? 'border-amber-300 bg-amber-50'
                    : 'border-emerald-200 bg-mint/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-xs font-extrabold uppercase tracking-wider ${
                      hasCapturedPoorAccuracy ? 'text-amber-900' : 'text-on-mint'
                    }`}
                  >
                    Hasil Lokasi Saat Ini (Belum Disimpan)
                  </span>
                  <a
                    href={buildGoogleMapsLocationUrl(
                      capturedPosition.lat,
                      capturedPosition.lng,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-extrabold text-primary hover:text-primary-hover inline-flex items-center gap-1"
                  >
                    <span>Pratinjau di Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                  <div className="rounded-lg bg-bg-surface border border-border-card px-3 py-2">
                    <span className="block text-xs font-bold text-text-muted">
                      Koordinat Terdeteksi
                    </span>
                    <span className="font-extrabold text-heading tabular-nums select-text">
                      {formatCoordinate6(capturedPosition.lat)},{' '}
                      {formatCoordinate6(capturedPosition.lng)}
                    </span>
                  </div>
                  <div className="rounded-lg bg-bg-surface border border-border-card px-3 py-2">
                    <span className="block text-xs font-bold text-text-muted">
                      Akurasi GPS
                    </span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        hasCapturedPoorAccuracy ? 'text-amber-800' : 'text-heading'
                      }`}
                    >
                      ± {formatAccuracyMeters(capturedPosition.accuracyMeter)}
                    </span>
                  </div>
                </div>

                {hasCapturedPoorAccuracy && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 pt-1 text-xs sm:text-sm font-bold text-amber-900"
                  >
                    <AlertTriangle
                      className="w-4 h-4 shrink-0 mt-0.5 text-amber-700"
                      aria-hidden="true"
                    />
                    <span>{POOR_GPS_ACCURACY_WARNING}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="max-w-xs space-y-1.5">
            <label
              htmlFor="school-radius-meter"
              className="block text-sm font-extrabold text-heading"
            >
              Radius (meter)
            </label>
            <input
              id="school-radius-meter"
              type="number"
              inputMode="numeric"
              min={MIN_RADIUS_METER}
              max={MAX_RADIUS_METER}
              step={1}
              value={radiusInput}
              onChange={(event) => handleRadiusChange(event.target.value)}
              disabled={isSaving}
              className="w-full h-11 px-3.5 rounded-xl border border-border-input bg-bg-surface text-sm font-bold text-heading tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary disabled:opacity-60"
            />
            <p className="text-xs font-semibold text-text-muted">
              Rekomendasi ceklok {DEFAULT_RADIUS_METER} meter (minimal{' '}
              {MIN_RADIUS_METER} m, maksimal {MAX_RADIUS_METER} m).
            </p>
            {(radiusError || (hasEditedRadiusRef.current && currentRadiusValidationError)) && (
              <p role="alert" className="text-xs font-bold text-error">
                {radiusError || currentRadiusValidationError}
              </p>
            )}
          </div>

          <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="submit"
              disabled={!canSave}
              className="min-h-[44px] px-5 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2
                    className="w-4 h-4 motion-safe-spin"
                    aria-hidden="true"
                  />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Simpan Lokasi Sekolah</span>
                </>
              )}
            </button>
            {!capturedPosition && savedLocation === null && !isLoading && (
              <span className="text-xs font-semibold text-text-muted">
                Ambil lokasi saat ini sebelum menyimpan pengaturan pertama kali.
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Dialog Konfirmasi Simpan Lokasi Sekolah */}
      {isConfirmOpen && activeTargetCoords && parsedRadius !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-school-location-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4 py-6"
        >
          <div className="w-full max-w-md rounded-2xl bg-bg-surface border border-border-card shadow-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-bg-page border border-border-card flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5 text-primary" aria-hidden="true" />
                </div>
                <h3
                  id="save-school-location-dialog-title"
                  className="text-base font-extrabold text-heading"
                >
                  Konfirmasi Simpan Lokasi Sekolah
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog konfirmasi"
                disabled={isSaving}
                onClick={() => setIsConfirmOpen(false)}
                className="p-1.5 rounded-lg text-text-muted hover:bg-bg-page cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm font-bold text-heading leading-relaxed">
              {SCHOOL_LOCATION_CONFIRMATION_MESSAGE}
            </p>

            <div className="rounded-xl border border-border-card bg-bg-page/70 px-3.5 py-3 text-xs sm:text-sm space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-text-muted">Koordinat:</span>
                <span className="font-extrabold text-heading tabular-nums">
                  {formatCoordinate6(activeTargetCoords.lat)},{' '}
                  {formatCoordinate6(activeTargetCoords.lng)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-text-muted">Radius:</span>
                <span className="font-extrabold text-heading tabular-nums">
                  {parsedRadius} meter
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsConfirmOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-border-card bg-bg-surface hover:bg-bg-page text-sm font-extrabold text-heading cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleConfirmSave}
                className="min-h-[44px] px-4 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSaving ? (
                  <>
                    <Loader2
                      className="w-4 h-4 motion-safe-spin"
                      aria-hidden="true"
                    />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <span>Ya, Simpan</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
