import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Keyboard,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  DEFAULT_RADIUS_METER,
  MAX_GPS_ACCURACY_METER,
  MAX_RADIUS_METER,
  MIN_RADIUS_METER,
  POOR_GPS_ACCURACY_WARNING,
  SCHOOL_CANDIDATE_CONFIRMATION_MESSAGE,
  SCHOOL_LOCATION_CONFIRMATION_MESSAGE,
  SCHOOL_LOCATION_RADIUS_HELPER_MESSAGE,
  SCHOOL_LOCATION_RESET_CONFIRMATION_MESSAGE,
  buildGoogleMapsLocationUrl,
  buildRadiusOnlyUpdateCoordinates,
  classifyCoordinateVerificationStatus,
  formatAccuracyMeters,
  formatCoordinate6,
  formatWitaDateTimeLabel,
  getCandidateSourceLabel,
  getResetLocationErrorMessage,
  getSaveLocationErrorMessage,
  isGpsAccuracyAcceptable,
  parseRadiusMeterInput,
  promoteSchoolCandidateToActive,
  requestCurrentSchoolGpsLocation,
  resetSchoolLocation,
  saveSchoolCandidateLocation,
  saveSchoolLocation,
  subscribeSchoolCandidateLocation,
  subscribeSchoolLocation,
  deleteSchoolCandidateLocation,
  validateManualCoordinateInputs,
  validateSchoolRadius,
  type CapturedGpsPosition,
  type SchoolLocationCandidateRecord,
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

type CoordinateInputMode = 'gps' | 'manual';

type ConfirmActionState =
  | {
      kind: 'save_active_gps';
      lat: number;
      lng: number;
      radiusMeter: number;
      accuracyMeter: number;
    }
  | {
      kind: 'save_active_radius';
      lat: number;
      lng: number;
      radiusMeter: number;
    }
  | {
      kind: 'save_candidate_draft';
      lat: number;
      lng: number;
      radiusMeter: number;
      sumber: 'gps_kurang_akurat' | 'manual';
      akurasiMeter: number | null;
    }
  | {
      kind: 'promote_candidate';
      candidate: SchoolLocationCandidateRecord;
    }
  | {
      kind: 'reset_active_location';
      location: SchoolLocationRecord;
    };

const LOCATION_LOAD_ERROR_MESSAGE =
  'Data lokasi sekolah belum bisa dimuat. Periksa internet lalu coba lagi.';
const NOTIFICATION_AUTO_DISMISS_MS = 5000;

export default function AdminSettingsTab({
  adminUid,
  adminEmail,
  isSessionActive = true,
}: AdminSettingsTabProps) {
  const [savedLocation, setSavedLocation] =
    useState<SchoolLocationRecord | null>(null);
  const [savedCandidate, setSavedCandidate] =
    useState<SchoolLocationCandidateRecord | null>(null);
  const [candidateLoadBlocked, setCandidateLoadBlocked] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const [inputMode, setInputMode] = useState<CoordinateInputMode>('gps');
  const [capturedPosition, setCapturedPosition] =
    useState<CapturedGpsPosition | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState('');

  const [manualLatInput, setManualLatInput] = useState('');
  const [manualLngInput, setManualLngInput] = useState('');
  const [hasEditedManualCoords, setHasEditedManualCoords] = useState(false);

  const [radiusInput, setRadiusInput] = useState(String(DEFAULT_RADIUS_METER));
  const [radiusError, setRadiusError] = useState('');
  const hasEditedRadiusRef = useRef(false);

  const [confirmAction, setConfirmAction] = useState<ConfirmActionState | null>(
    null,
  );
  const [manualVerifyChecked, setManualVerifyChecked] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeletingCandidate, setIsDeletingCandidate] = useState(false);
  const [resetError, setResetError] = useState('');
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
    if (!confirmAction || isSaving) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setConfirmAction(null);
        setManualVerifyChecked(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmAction, isSaving]);

  // Langganan realtime dokumen aktif /pengaturan/lokasiSekolah
  useEffect(() => {
    if (!isSessionActive) return;

    let isMounted = true;
    setIsLoading(true);
    setHasLoadError(false);

    const unsubscribe = subscribeSchoolLocation({
      onData: (record) => {
        if (!isMounted) return;
        setSavedLocation(record);
        if (record === null) {
          setResetError('');
        } else if (!hasEditedRadiusRef.current) {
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

  // Langganan realtime draf belum terverifikasi /pengaturan/kandidatLokasiSekolah
  useEffect(() => {
    if (!isSessionActive) return;

    let isMounted = true;
    setCandidateLoadBlocked(false);

    const unsubscribe = subscribeSchoolCandidateLocation({
      onData: (candidate) => {
        if (!isMounted) return;
        setSavedCandidate(candidate);
        setCandidateLoadBlocked(false);
      },
      onError: () => {
        if (!isMounted || !auth.currentUser) return;
        setCandidateLoadBlocked(true);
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

  const manualValidation = validateManualCoordinateInputs(
    manualLatInput,
    manualLngInput,
  );
  const hasAnyManualInput =
    manualLatInput.trim().length > 0 || manualLngInput.trim().length > 0;

  const hasCapturedPoorAccuracy =
    capturedPosition !== null &&
    !isGpsAccuracyAcceptable(capturedPosition.accuracyMeter);

  const gpsClassification =
    capturedPosition !== null
      ? classifyCoordinateVerificationStatus({
          source: 'gps',
          accuracyMeter: capturedPosition.accuracyMeter,
        })
      : null;

  const isManualModeReady =
    inputMode === 'manual' && manualValidation.ok === true;
  const isGpsModeReady = inputMode === 'gps' && capturedPosition !== null;
  const isRadiusOnlyEditMode =
    inputMode === 'gps' && capturedPosition === null && savedLocation !== null;

  const isSavingUnverifiedDraft =
    inputMode === 'manual' ||
    (inputMode === 'gps' && hasCapturedPoorAccuracy);

  const canSubmitForm =
    !isLoading &&
    !isLocating &&
    !isSaving &&
    !isDeletingCandidate &&
    currentRadiusValidationError === '' &&
    (isManualModeReady || isGpsModeReady || isRadiusOnlyEditMode);

  const handleSwitchMode = (mode: CoordinateInputMode) => {
    if (isLocating || isSaving) return;
    setInputMode(mode);
    setGeoError('');
    setNotification(null);
    if (mode === 'manual' && !hasEditedManualCoords) {
      if (savedCandidate) {
        setManualLatInput(formatCoordinate6(savedCandidate.lat));
        setManualLngInput(formatCoordinate6(savedCandidate.lng));
      } else if (capturedPosition) {
        setManualLatInput(formatCoordinate6(capturedPosition.lat));
        setManualLngInput(formatCoordinate6(capturedPosition.lng));
      } else if (savedLocation) {
        setManualLatInput(formatCoordinate6(savedLocation.lat));
        setManualLngInput(formatCoordinate6(savedLocation.lng));
      }
    }
  };

  const handleCaptureCurrentLocation = async () => {
    if (isLocatingRef.current || isSavingRef.current) return;

    isLocatingRef.current = true;
    setIsLocating(true);
    setInputMode('gps');
    setCapturedPosition(null);
    setGeoError('');
    setNotification(null);

    try {
      const position = await requestCurrentSchoolGpsLocation();
      setCapturedPosition(position);
    } catch (error) {
      setCapturedPosition(null);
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
    setManualVerifyChecked(false);

    if (currentRadiusValidationError || parsedRadius === null) {
      setRadiusError(
        currentRadiusValidationError || 'Radius wajib diisi dengan angka valid.',
      );
      return;
    }

    if (inputMode === 'manual') {
      if (!manualValidation.ok) {
        setHasEditedManualCoords(true);
        setGeoError(manualValidation.error);
        return;
      }
      setConfirmAction({
        kind: 'save_candidate_draft',
        lat: manualValidation.lat,
        lng: manualValidation.lng,
        radiusMeter: parsedRadius,
        sumber: 'manual',
        akurasiMeter: null,
      });
      return;
    }

    if (capturedPosition) {
      if (isGpsAccuracyAcceptable(capturedPosition.accuracyMeter)) {
        setConfirmAction({
          kind: 'save_active_gps',
          lat: capturedPosition.lat,
          lng: capturedPosition.lng,
          radiusMeter: parsedRadius,
          accuracyMeter: capturedPosition.accuracyMeter,
        });
      } else {
        setConfirmAction({
          kind: 'save_candidate_draft',
          lat: capturedPosition.lat,
          lng: capturedPosition.lng,
          radiusMeter: parsedRadius,
          sumber: 'gps_kurang_akurat',
          akurasiMeter: capturedPosition.accuracyMeter,
        });
      }
      return;
    }

    if (savedLocation) {
      const radiusOnlyUpdate = buildRadiusOnlyUpdateCoordinates(
        savedLocation,
        parsedRadius,
      );
      setConfirmAction({
        kind: 'save_active_radius',
        lat: radiusOnlyUpdate.lat,
        lng: radiusOnlyUpdate.lng,
        radiusMeter: radiusOnlyUpdate.radiusMeter,
      });
      return;
    }

    setGeoError(
      'Ambil lokasi GPS saat ini atau gunakan input manual terlebih dahulu.',
    );
  };

  const handleConfirmAction = async () => {
    if (isSavingRef.current || !confirmAction) return;

    if (
      confirmAction.kind === 'promote_candidate' &&
      !manualVerifyChecked
    ) {
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);
    setNotification(null);
    setResetError('');

    try {
      if (confirmAction.kind === 'save_active_gps') {
        await saveSchoolLocation({
          lat: confirmAction.lat,
          lng: confirmAction.lng,
          radiusMeter: confirmAction.radiusMeter,
          adminUid,
          adminEmail,
          verificationMode: 'gps_akurat',
          capturedAccuracyMeter: confirmAction.accuracyMeter,
        });
        hasEditedRadiusRef.current = false;
        setCapturedPosition(null);
        setGeoError('');
        setRadiusError('');
        setResetError('');
        setConfirmAction(null);
        setNotification({
          type: 'success',
          text: 'Lokasi sekolah terverifikasi berhasil disimpan dan aktif untuk absensi.',
        });
      } else if (confirmAction.kind === 'save_active_radius') {
        await saveSchoolLocation({
          lat: confirmAction.lat,
          lng: confirmAction.lng,
          radiusMeter: confirmAction.radiusMeter,
          adminUid,
          adminEmail,
          verificationMode: 'update_radius_terverifikasi',
        });
        hasEditedRadiusRef.current = false;
        setGeoError('');
        setRadiusError('');
        setResetError('');
        setConfirmAction(null);
        setNotification({
          type: 'success',
          text: 'Radius lokasi sekolah berhasil diperbarui.',
        });
      } else if (confirmAction.kind === 'save_candidate_draft') {
        await saveSchoolCandidateLocation({
          lat: confirmAction.lat,
          lng: confirmAction.lng,
          radiusMeter: confirmAction.radiusMeter,
          sumber: confirmAction.sumber,
          akurasiMeter: confirmAction.akurasiMeter,
          adminUid,
          adminEmail,
        });
        setGeoError('');
        setRadiusError('');
        setConfirmAction(null);
        setNotification({
          type: 'success',
          text: 'Draf koordinat (Belum Terverifikasi) disimpan. Titik ceklok aktif guru tidak berubah.',
        });
      } else if (confirmAction.kind === 'promote_candidate') {
        await promoteSchoolCandidateToActive({
          lat: confirmAction.candidate.lat,
          lng: confirmAction.candidate.lng,
          radiusMeter: confirmAction.candidate.radiusMeter,
          adminUid,
          adminEmail,
          verificationMode: 'verifikasi_manual',
          verifiedOnSiteConfirmed: true,
        });
        hasEditedRadiusRef.current = false;
        setManualVerifyChecked(false);
        setResetError('');
        setConfirmAction(null);
        setNotification({
          type: 'success',
          text: 'Koordinat berhasil diverifikasi dan diaktifkan sebagai titik ceklok guru.',
        });
      } else if (confirmAction.kind === 'reset_active_location') {
        await resetSchoolLocation();
        hasEditedRadiusRef.current = false;
        setSavedLocation(null);
        setCapturedPosition(null);
        setManualLatInput('');
        setManualLngInput('');
        setHasEditedManualCoords(false);
        setRadiusInput(String(DEFAULT_RADIUS_METER));
        setGeoError('');
        setRadiusError('');
        setResetError('');
        setConfirmAction(null);
        setNotification({
          type: 'success',
          text: 'Lokasi sekolah berhasil direset. Status saat ini belum diatur.',
        });
      }
    } catch (error) {
      const actionKind = confirmAction.kind;
      setConfirmAction(null);
      setManualVerifyChecked(false);
      if (actionKind === 'reset_active_location') {
        const message = getResetLocationErrorMessage(error);
        setResetError(message);
        setNotification({
          type: 'error',
          text: message,
        });
      } else {
        setNotification({
          type: 'error',
          text: getSaveLocationErrorMessage(error, actionKind),
        });
      }
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleDeleteCandidate = async () => {
    if (isDeletingCandidate || isSaving) return;
    setIsDeletingCandidate(true);
    setNotification(null);
    try {
      await deleteSchoolCandidateLocation();
      setNotification({
        type: 'success',
        text: 'Draf koordinat belum terverifikasi telah dihapus.',
      });
    } catch {
      setNotification({
        type: 'error',
        text: 'Draf koordinat belum bisa dihapus. Periksa koneksi atau aturan Firestore.',
      });
    } finally {
      setIsDeletingCandidate(false);
    }
  };

  const isFormSubmittingActive = confirmAction !== null && isSaving;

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
              Tetapkan titik ceklok sekolah dari lokasi saat ini atau input
              koordinat manual. Guru hanya absen menggunakan titik ceklok yang
              aktif dan terverifikasi.
            </p>
          </div>
        </div>

        {/* Status Titik Ceklok Aktif Saat Ini */}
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
          <div className="rounded-xl border border-dashed border-border-input bg-bg-page/60 px-4 py-4 space-y-1">
            <p className="text-sm font-bold text-heading">
              Lokasi sekolah belum diatur.
            </p>
            <p className="text-xs font-semibold text-text-muted">
              Guru belum dapat melakukan absensi sampai titik ceklok aktif
              ditetapkan dan diverifikasi.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border-card bg-bg-page/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
                  Titik Ceklok Aktif
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-mint/70 px-2 py-0.5 text-[11px] font-extrabold text-on-mint">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Terverifikasi</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
                <button
                  type="button"
                  disabled={
                    isLoading || isLocating || isSaving || isDeletingCandidate
                  }
                  onClick={() => {
                    setManualVerifyChecked(false);
                    setResetError('');
                    setConfirmAction({
                      kind: 'reset_active_location',
                      location: savedLocation,
                    });
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-error-border bg-bg-surface hover:bg-error-bg text-error text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Lokasi Sekolah</span>
                </button>
              </div>
            </div>

            {resetError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2.5 rounded-xl border border-error-border bg-error-bg px-3.5 py-2.5 text-xs sm:text-sm font-bold text-error"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{resetError}</span>
                </div>
                <button
                  type="button"
                  aria-label="Tutup pesan gagal reset"
                  onClick={() => setResetError('')}
                  className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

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
                <dt className="text-xs font-bold text-text-muted">
                  Radius Aktif
                </dt>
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
            <p className="text-xs font-semibold text-text-muted">
              {SCHOOL_LOCATION_RADIUS_HELPER_MESSAGE}
            </p>
          </div>
        )}

        {/* Draf Koordinat Belum Terverifikasi (terpisah dari titik aktif guru) */}
        {savedCandidate && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-950">
                  Draf Koordinat Sekolah
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Belum Terverifikasi</span>
                </span>
              </div>
              <a
                href={buildGoogleMapsLocationUrl(
                  savedCandidate.lat,
                  savedCandidate.lng,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-amber-300 bg-bg-surface text-primary hover:text-primary-hover text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <span>Pratinjau di Google Maps</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>

            <p className="text-xs font-bold text-amber-900">
              Koordinat draf ini belum menjadi titik ceklok aktif. Guru tetap
              menggunakan Titik Ceklok Aktif di atas sampai draf ini diperiksa
              dan diverifikasi.
            </p>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs sm:text-sm">
              <div className="rounded-lg bg-bg-surface border border-amber-200 px-3 py-2">
                <dt className="text-xs font-bold text-text-muted">
                  Koordinat Draf
                </dt>
                <dd className="font-extrabold text-heading tabular-nums select-text">
                  {formatCoordinate6(savedCandidate.lat)},{' '}
                  {formatCoordinate6(savedCandidate.lng)}
                </dd>
              </div>
              <div className="rounded-lg bg-bg-surface border border-amber-200 px-3 py-2">
                <dt className="text-xs font-bold text-text-muted">
                  Sumber &amp; Radius
                </dt>
                <dd className="font-bold text-heading tabular-nums">
                  {getCandidateSourceLabel(
                    savedCandidate.sumber,
                    savedCandidate.akurasiMeter,
                  )}{' '}
                  · {savedCandidate.radiusMeter} m
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={isLocating || isSaving || isDeletingCandidate}
                onClick={handleCaptureCurrentLocation}
                className="min-h-[40px] px-3.5 rounded-xl border border-primary/35 bg-bg-surface hover:bg-primary/5 text-primary text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Verifikasi di Lokasi (GPS ≤ {MAX_GPS_ACCURACY_METER} m)</span>
              </button>

              <button
                type="button"
                disabled={isLocating || isSaving || isDeletingCandidate}
                onClick={() => {
                  setManualVerifyChecked(false);
                  setConfirmAction({
                    kind: 'promote_candidate',
                    candidate: savedCandidate,
                  });
                }}
                className="min-h-[40px] px-3.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Verifikasi &amp; Aktifkan</span>
              </button>

              <button
                type="button"
                disabled={isLocating || isSaving || isDeletingCandidate}
                onClick={handleDeleteCandidate}
                className="min-h-[40px] px-3 rounded-xl border border-amber-300 bg-bg-surface hover:bg-error-bg text-error text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isDeletingCandidate ? (
                  <Loader2
                    className="w-3.5 h-3.5 motion-safe-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Hapus Draf</span>
              </button>
            </div>
          </div>
        )}

        {candidateLoadBlocked && (
          <p className="text-xs font-semibold text-amber-800">
            Catatan: Draf koordinat belum dapat disinkronkan sebelum aturan
            keamanan Firestore terbaru diterapkan.
          </p>
        )}

        {/* Form Pengaturan Lokasi & Radius */}
        <form onSubmit={handleRequestSaveConfirmation} className="space-y-4">
          {/* Pilihan Metode Penetapan Koordinat */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSwitchMode('gps')}
                disabled={isLocating || isSaving}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-60 ${
                  inputMode === 'gps'
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border-card bg-bg-page text-heading hover:bg-border-card/40'
                }`}
              >
                <Navigation className="w-4 h-4" aria-hidden="true" />
                <span>GPS Perangkat</span>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchMode('manual')}
                disabled={isLocating || isSaving}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer disabled:opacity-60 ${
                  inputMode === 'manual'
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border-card bg-bg-page text-heading hover:bg-border-card/40'
                }`}
              >
                <Keyboard className="w-4 h-4" aria-hidden="true" />
                <span>Input Manual (Latitude &amp; Longitude)</span>
              </button>
            </div>

            {inputMode === 'gps' ? (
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
                    Pengambilan GPS berulang hingga 15 detik dengan batas akurasi
                    ≤ {MAX_GPS_ACCURACY_METER} meter (lebih dari{' '}
                    {MAX_GPS_ACCURACY_METER} meter otomatis ditolak). Lokasi
                    bebas diambil dari mana saja tanpa batasan jarak lokasi lama.
                  </p>
                </div>

                {capturedPosition && gpsClassification && (
                  <div
                    className={`rounded-xl border p-4 space-y-2 ${
                      gpsClassification.statusVerifikasi === 'unverified'
                        ? 'border-amber-300 bg-amber-50'
                        : 'border-emerald-200 bg-mint/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-xs font-extrabold uppercase tracking-wider ${
                            gpsClassification.statusVerifikasi === 'unverified'
                              ? 'text-amber-900'
                              : 'text-on-mint'
                          }`}
                        >
                          Hasil Lokasi GPS (Belum Disimpan)
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-extrabold ${
                            gpsClassification.statusVerifikasi === 'unverified'
                              ? 'border-amber-300 bg-amber-100 text-amber-900'
                              : 'border-emerald-200 bg-bg-surface text-on-mint'
                          }`}
                        >
                          {gpsClassification.statusVerifikasi ===
                          'unverified' ? (
                            <>
                              <AlertTriangle
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                              <span>Belum Terverifikasi</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
                              <span>GPS Akurat &amp; Terverifikasi</span>
                            </>
                          )}
                        </span>
                      </div>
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
                        <ExternalLink
                          className="w-3.5 h-3.5"
                          aria-hidden="true"
                        />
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
                            hasCapturedPoorAccuracy
                              ? 'text-amber-800'
                              : 'text-heading'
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
            ) : (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-900">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Belum Terverifikasi (Input Manual)</span>
                  </span>
                  {manualValidation.ok && (
                    <a
                      href={buildGoogleMapsLocationUrl(
                        manualValidation.lat,
                        manualValidation.lng,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-extrabold text-primary hover:text-primary-hover inline-flex items-center gap-1"
                    >
                      <span>Pratinjau di Google Maps</span>
                      <ExternalLink
                        className="w-3.5 h-3.5"
                        aria-hidden="true"
                      />
                    </a>
                  )}
                </div>

                <p className="text-xs font-semibold text-amber-900">
                  Masukkan koordinat titik sekolah (misalnya dari Google Maps).
                  Koordinat manual akan disimpan sebagai draf{' '}
                  <span className="font-extrabold">Belum Terverifikasi</span>{' '}
                  dan tidak otomatis menjadi titik ceklok aktif guru.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="manual-school-lat"
                      className="block text-xs font-extrabold text-heading"
                    >
                      Latitude (Lintang)
                    </label>
                    <input
                      id="manual-school-lat"
                      type="text"
                      inputMode="decimal"
                      placeholder="-8.583069"
                      value={manualLatInput}
                      onChange={(event) => {
                        setHasEditedManualCoords(true);
                        setManualLatInput(event.target.value);
                        setGeoError('');
                        setNotification(null);
                      }}
                      disabled={isSaving}
                      className="w-full h-11 px-3.5 rounded-xl border border-border-input bg-bg-surface text-sm font-bold text-heading tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary disabled:opacity-60"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="manual-school-lng"
                      className="block text-xs font-extrabold text-heading"
                    >
                      Longitude (Bujur)
                    </label>
                    <input
                      id="manual-school-lng"
                      type="text"
                      inputMode="decimal"
                      placeholder="116.116543"
                      value={manualLngInput}
                      onChange={(event) => {
                        setHasEditedManualCoords(true);
                        setManualLngInput(event.target.value);
                        setGeoError('');
                        setNotification(null);
                      }}
                      disabled={isSaving}
                      className="w-full h-11 px-3.5 rounded-xl border border-border-input bg-bg-surface text-sm font-bold text-heading tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary disabled:opacity-60"
                    />
                  </div>
                </div>

                {(hasEditedManualCoords || hasAnyManualInput) &&
                  !manualValidation.ok && (
                    <p role="alert" className="text-xs font-bold text-error">
                      {manualValidation.error}
                    </p>
                  )}
              </div>
            )}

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
              {SCHOOL_LOCATION_RADIUS_HELPER_MESSAGE} (Rentang pengaturan{' '}
              {MIN_RADIUS_METER}–{MAX_RADIUS_METER} m).
            </p>
            {(radiusError ||
              (hasEditedRadiusRef.current && currentRadiusValidationError)) && (
              <p role="alert" className="text-xs font-bold text-error">
                {radiusError || currentRadiusValidationError}
              </p>
            )}
          </div>

          <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="submit"
              disabled={!canSubmitForm}
              className={`min-h-[44px] px-5 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
                isSavingUnverifiedDraft
                  ? 'bg-amber-700 hover:bg-amber-800 text-white'
                  : 'bg-primary hover:bg-primary-hover text-on-primary'
              }`}
            >
              {isFormSubmittingActive ? (
                <>
                  <Loader2
                    className="w-4 h-4 motion-safe-spin"
                    aria-hidden="true"
                  />
                  <span>Menyimpan...</span>
                </>
              ) : isSavingUnverifiedDraft ? (
                <>
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Simpan sebagai Draf (Belum Terverifikasi)</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Simpan Lokasi Sekolah</span>
                </>
              )}
            </button>
            {inputMode === 'gps' &&
              !capturedPosition &&
              savedLocation === null &&
              !isLoading && (
                <span className="text-xs font-semibold text-text-muted">
                  Ambil lokasi GPS atau pilih Input Manual sebelum menyimpan.
                </span>
              )}
          </div>
        </form>
      </section>

      {/* Dialog Konfirmasi Simpan / Aktivasi Lokasi Sekolah */}
      {confirmAction && (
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
                  {confirmAction.kind === 'save_candidate_draft'
                    ? 'Simpan Draf Belum Terverifikasi'
                    : confirmAction.kind === 'promote_candidate'
                      ? 'Verifikasi & Aktifkan Titik Ceklok'
                      : confirmAction.kind === 'reset_active_location'
                        ? 'Konfirmasi Reset Lokasi Sekolah'
                        : 'Konfirmasi Simpan Lokasi Sekolah'}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup dialog konfirmasi"
                disabled={isSaving}
                onClick={() => {
                  setConfirmAction(null);
                  setManualVerifyChecked(false);
                }}
                className="p-1.5 rounded-lg text-text-muted hover:bg-bg-page cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm font-bold text-heading leading-relaxed">
              {confirmAction.kind === 'save_candidate_draft'
                ? SCHOOL_CANDIDATE_CONFIRMATION_MESSAGE
                : confirmAction.kind === 'promote_candidate'
                  ? 'Titik draf ini akan ditetapkan sebagai Titik Ceklok Aktif untuk absensi seluruh guru.'
                  : confirmAction.kind === 'reset_active_location'
                    ? SCHOOL_LOCATION_RESET_CONFIRMATION_MESSAGE
                    : SCHOOL_LOCATION_CONFIRMATION_MESSAGE}
            </p>

            {confirmAction.kind === 'promote_candidate' && (
              <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={manualVerifyChecked}
                  onChange={(event) =>
                    setManualVerifyChecked(event.target.checked)
                  }
                  disabled={isSaving}
                  className="mt-0.5 h-4 w-4 accent-amber-700"
                />
                <span>
                  Saya telah memeriksa titik koordinat ini di lokasi sekolah /
                  pratinjau peta dan memastikan lokasinya sesuai untuk absensi
                  guru.
                </span>
              </label>
            )}

            <div className="rounded-xl border border-border-card bg-bg-page/70 px-3.5 py-3 text-xs sm:text-sm space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-text-muted">Koordinat:</span>
                <span className="font-extrabold text-heading tabular-nums">
                  {confirmAction.kind === 'promote_candidate'
                    ? `${formatCoordinate6(confirmAction.candidate.lat)}, ${formatCoordinate6(confirmAction.candidate.lng)}`
                    : confirmAction.kind === 'reset_active_location'
                      ? `${formatCoordinate6(confirmAction.location.lat)}, ${formatCoordinate6(confirmAction.location.lng)}`
                      : `${formatCoordinate6(confirmAction.lat)}, ${formatCoordinate6(confirmAction.lng)}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-text-muted">Radius:</span>
                <span className="font-extrabold text-heading tabular-nums">
                  {confirmAction.kind === 'promote_candidate'
                    ? confirmAction.candidate.radiusMeter
                    : confirmAction.kind === 'reset_active_location'
                      ? confirmAction.location.radiusMeter
                      : confirmAction.radiusMeter}{' '}
                  meter
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setConfirmAction(null);
                  setManualVerifyChecked(false);
                }}
                className="min-h-[44px] px-4 rounded-xl border border-border-card bg-bg-surface hover:bg-bg-page text-sm font-extrabold text-heading cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  isSaving ||
                  (confirmAction.kind === 'promote_candidate' &&
                    !manualVerifyChecked)
                }
                onClick={handleConfirmAction}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  confirmAction.kind === 'reset_active_location'
                    ? 'bg-error hover:bg-red-800 text-white'
                    : confirmAction.kind === 'save_candidate_draft' ||
                        confirmAction.kind === 'promote_candidate'
                      ? 'bg-amber-700 hover:bg-amber-800 text-white'
                      : 'bg-primary hover:bg-primary-hover text-on-primary'
                }`}
              >
                {isSaving ? (
                  <>
                    <Loader2
                      className="w-4 h-4 motion-safe-spin"
                      aria-hidden="true"
                    />
                    <span>
                      {confirmAction.kind === 'reset_active_location'
                        ? 'Mereset...'
                        : 'Menyimpan...'}
                    </span>
                  </>
                ) : (
                  <span>
                    {confirmAction.kind === 'save_candidate_draft'
                      ? 'Ya, Simpan Draf'
                      : confirmAction.kind === 'promote_candidate'
                        ? 'Ya, Verifikasi & Aktifkan'
                        : confirmAction.kind === 'reset_active_location'
                          ? 'Ya, Reset Lokasi Sekolah'
                          : 'Ya, Simpan'}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
