import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  AlertCircle,
  Ban,
  CalendarCheck,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  LogOut,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { OperationType, auth, db, handleFirestoreError } from '../firebase';
import {
  STATUS_REASON_MAX_LENGTH,
  canDeleteTeacherAccount,
  deleteTeacherAccountAndHistory,
  formatFirestoreDateTime,
  getActionLabel,
  getStatusLabel,
  getVisibleAdminCardActions,
  mapUserSnapshotData,
  toMillis,
  updateTeacherAccountStatus,
  validateDeletionReason,
  validateRejectionReason,
  type AdminAccountAction,
  type CanonicalAccountStatus,
  type StatusHistoryEntry,
  type UserProfile,
} from '../services/userProfile';
import AdminAbsensiRecapTab from './AdminAbsensiRecapTab';
import AdminSettingsTab from './AdminSettingsTab';
import MadrasahLogo from './MadrasahLogo';

interface AdminAccountManagementPageProps {
  adminProfile: UserProfile;
  isSessionActive?: boolean;
  onLogout: () => Promise<void>;
}

type AdminViewTab =
  | 'pending'
  | 'all'
  | 'active'
  | 'rejected'
  | 'blocked'
  | 'history';

interface ActionDialogState {
  user: UserProfile;
  action: AdminAccountAction;
}

interface ToastMessage {
  type: 'success' | 'error';
  text: string;
}

const STATUS_BADGE_CLASSES: Record<CanonicalAccountStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  active: 'bg-mint text-on-mint border-emerald-200',
  rejected: 'bg-error-bg text-error border-error-border',
  blocked: 'bg-slate-100 text-slate-700 border-slate-300',
};

function StatusTag({ status }: { status: CanonicalAccountStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-extrabold whitespace-nowrap ${STATUS_BADGE_CLASSES[status]}`}
    >
      {status === 'pending' && <Clock className="w-3.5 h-3.5" aria-hidden="true" />}
      {status === 'active' && (
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      {status === 'rejected' && (
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      {status === 'blocked' && <Ban className="w-3.5 h-3.5" aria-hidden="true" />}
      <span>{getStatusLabel(status)}</span>
    </span>
  );
}

export default function AdminAccountManagementPage({
  adminProfile,
  isSessionActive = true,
  onLogout,
}: AdminAccountManagementPageProps) {
  const [teachers, setTeachers] = useState<UserProfile[]>([]);
  const [isTeachersLoading, setIsTeachersLoading] = useState(true);
  const [teachersError, setTeachersError] = useState('');

  const [historyEntries, setHistoryEntries] = useState<StatusHistoryEntry[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');

  const [mainTab, setMainTab] = useState<'akun' | 'absensi' | 'pengaturan'>(
    'akun',
  );
  const [activeTab, setActiveTab] = useState<AdminViewTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');

  const [actionDialog, setActionDialog] = useState<ActionDialogState | null>(
    null,
  );
  const [actionReason, setActionReason] = useState('');
  const [actionReasonError, setActionReasonError] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  const [historyModalUser, setHistoryModalUser] = useState<UserProfile | null>(
    null,
  );
  const [deleteDialogUser, setDeleteDialogUser] = useState<UserProfile | null>(
    null,
  );
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteReasonError, setDeleteReasonError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [hasActiveAuth, setHasActiveAuth] = useState(() =>
    Boolean(
      auth.currentUser &&
        auth.currentUser.uid === adminProfile.uid &&
        auth.currentUser.emailVerified,
    ),
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setHasActiveAuth(
        Boolean(
          currentUser &&
            currentUser.uid === adminProfile.uid &&
            currentUser.emailVerified,
        ),
      );
    });
    return () => unsubscribe();
  }, [adminProfile.uid]);

  const canSubscribeAdminData = isSessionActive && !isLoggingOut && hasActiveAuth;
  const canSubscribeAdminDataRef = useRef(canSubscribeAdminData);
  canSubscribeAdminDataRef.current = canSubscribeAdminData;

  useEffect(() => {
    if (!canSubscribeAdminData) return;

    setIsTeachersLoading(true);
    setTeachersError('');

    const unsubscribe = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        const list: UserProfile[] = [];
        snapshot.forEach((docSnap) => {
          const mapped = mapUserSnapshotData(
            docSnap.id,
            docSnap.data() as Record<string, unknown>,
          );
          if (mapped.uid !== adminProfile.uid && mapped.role === 'guru') {
            list.push(mapped);
          }
        });

        list.sort(
          (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt),
        );
        setTeachers(list);
        setIsTeachersLoading(false);
      },
      (error) => {
        if (!auth.currentUser || !canSubscribeAdminDataRef.current) {
          return;
        }
        setIsTeachersLoading(false);
        setTeachersError(
          'Gagal memuat daftar akun guru dari server. Periksa koneksi internet Anda.',
        );
        try {
          handleFirestoreError(error, OperationType.LIST, 'users');
        } catch {
          // Dicatat di console oleh handleFirestoreError
        }
      },
    );

    return () => unsubscribe();
  }, [adminProfile.uid, canSubscribeAdminData]);

  useEffect(() => {
    if (!canSubscribeAdminData) return;

    setIsHistoryLoading(true);
    setHistoryError('');

    const historyQuery = query(
      collection(db, 'statusHistory'),
      orderBy('changedAt', 'desc'),
      limit(200),
    );

    const unsubscribe = onSnapshot(
      historyQuery,
      (snapshot) => {
        const entries: StatusHistoryEntry[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            targetUid: typeof data.targetUid === 'string' ? data.targetUid : '',
            targetName:
              typeof data.targetName === 'string' ? data.targetName : '',
            targetEmail:
              typeof data.targetEmail === 'string' ? data.targetEmail : '',
            previousStatus:
              typeof data.previousStatus === 'string'
                ? (data.previousStatus as StatusHistoryEntry['previousStatus'])
                : 'none',
            newStatus:
              typeof data.newStatus === 'string'
                ? (data.newStatus as CanonicalAccountStatus)
                : 'pending',
            actionType:
              typeof data.actionType === 'string'
                ? (data.actionType as StatusHistoryEntry['actionType'])
                : 'register',
            reason: typeof data.reason === 'string' ? data.reason : '',
            changedByUid:
              typeof data.changedByUid === 'string' ? data.changedByUid : '',
            changedByEmail:
              typeof data.changedByEmail === 'string'
                ? data.changedByEmail
                : '',
            changedAt: data.changedAt,
          };
        });
        setHistoryEntries(entries);
        setIsHistoryLoading(false);
      },
      (error) => {
        if (!auth.currentUser || !canSubscribeAdminDataRef.current) {
          return;
        }
        setIsHistoryLoading(false);
        setHistoryError('Gagal memuat riwayat aktivitas perubahan status.');
        try {
          handleFirestoreError(error, OperationType.LIST, 'statusHistory');
        } catch {
          // Dicatat di console oleh handleFirestoreError
        }
      },
    );

    return () => unsubscribe();
  }, [canSubscribeAdminData]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const counts = useMemo(() => {
    let pending = 0;
    let active = 0;
    let rejected = 0;
    let blocked = 0;
    for (const teacher of teachers) {
      if (teacher.status === 'pending') pending += 1;
      else if (teacher.status === 'active') active += 1;
      else if (teacher.status === 'rejected') rejected += 1;
      else if (teacher.status === 'blocked') blocked += 1;
    }
    return {
      all: teachers.length,
      pending,
      active,
      rejected,
      blocked,
    };
  }, [teachers]);

  const filteredTeachers = useMemo(() => {
    if (activeTab === 'history') return [];
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return teachers.filter((teacher) => {
      if (activeTab !== 'all' && teacher.status !== activeTab) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        teacher.namaLengkap.toLowerCase().includes(normalizedQuery) ||
        teacher.email.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [teachers, activeTab, searchQuery]);

  const filteredHistory = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (!normalizedQuery) return historyEntries;
    return historyEntries.filter(
      (entry) =>
        entry.targetName.toLowerCase().includes(normalizedQuery) ||
        entry.targetEmail.toLowerCase().includes(normalizedQuery) ||
        entry.reason.toLowerCase().includes(normalizedQuery) ||
        entry.changedByEmail.toLowerCase().includes(normalizedQuery),
    );
  }, [historyEntries, searchQuery]);

  const selectedUserHistory = useMemo(() => {
    if (!historyModalUser) return [];
    return historyEntries.filter(
      (entry) =>
        entry.targetUid === historyModalUser.uid ||
        (historyModalUser.docId && entry.targetUid === historyModalUser.docId),
    );
  }, [historyEntries, historyModalUser]);

  const openActionDialog = (
    user: UserProfile,
    action: AdminAccountAction,
  ) => {
    setActionDialog({ user, action });
    setActionReason('');
    setActionReasonError('');
  };

  const closeActionDialog = () => {
    if (isSubmittingAction) return;
    setActionDialog(null);
    setActionReason('');
    setActionReasonError('');
  };

  const handleConfirmAction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!actionDialog || isSubmittingAction) return;

    const { user, action } = actionDialog;
    if (action === 'reject') {
      const reasonErr = validateRejectionReason(actionReason);
      if (reasonErr) {
        setActionReasonError(reasonErr);
        return;
      }
    }

    setActionReasonError('');
    setIsSubmittingAction(true);

    try {
      await updateTeacherAccountStatus({
        targetUser: user,
        action,
        reason: actionReason,
        adminUid: adminProfile.uid,
        adminEmail: adminProfile.email,
      });

      const displayName =
        user.namaLengkap || user.email || 'Guru Terdaftar';
      const feedbackText =
        action === 'approve'
          ? `Akun ${displayName} berhasil disetujui dan kini aktif.`
          : action === 'reject'
            ? `Pendaftaran ${displayName} ditolak dengan alasan tercatat.`
            : action === 'block'
              ? `Akun ${displayName} telah diblokir.`
              : `Akun ${displayName} berhasil diaktifkan kembali.`;

      setToast({ type: 'success', text: feedbackText });
      setActionDialog(null);
      setActionReason('');
    } catch (error) {
      const msg =
        error instanceof Error && error.message.includes('PERMISSION_DENIED')
          ? 'Operasi ditolak oleh aturan keamanan Firestore. Periksa hak akses admin Anda.'
          : error instanceof Error && error.message
            ? error.message
            : 'Gagal memperbarui status akun guru. Coba lagi.';
      setActionReasonError(msg);
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const openDeleteDialog = (user: UserProfile) => {
    if (!canDeleteTeacherAccount(user, adminProfile.uid)) return;
    setDeleteDialogUser(user);
    setDeleteReason('');
    setDeleteReasonError('');
    setDeleteError('');
  };

  const closeDeleteDialog = () => {
    if (isDeletingUser) return;
    setDeleteDialogUser(null);
    setDeleteReason('');
    setDeleteReasonError('');
    setDeleteError('');
  };

  const handleConfirmDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!deleteDialogUser || isDeletingUser) return;

    if (!canDeleteTeacherAccount(deleteDialogUser, adminProfile.uid)) {
      setDeleteError(
        'Penghapusan hanya diperbolehkan untuk akun guru berstatus aktif.',
      );
      return;
    }

    const reasonError = validateDeletionReason(deleteReason);
    if (reasonError) {
      setDeleteReasonError(reasonError);
      return;
    }

    setDeleteReasonError('');
    setDeleteError('');
    setIsDeletingUser(true);

    const target = deleteDialogUser;
    const displayName =
      target.namaLengkap || target.email || 'Guru Terdaftar';

    try {
      await deleteTeacherAccountAndHistory({
        targetUser: target,
        adminUid: adminProfile.uid,
        reason: deleteReason.trim(),
      });

      if (
        historyModalUser &&
        (historyModalUser.docId ?? historyModalUser.uid) ===
          (target.docId ?? target.uid)
      ) {
        setHistoryModalUser(null);
      }

      setDeleteDialogUser(null);
      setDeleteReason('');
      setDeleteReasonError('');
      setToast({
        type: 'success',
        text: `Akun ${displayName} beserta riwayatnya berhasil dihapus permanen dari Apsen.`,
      });
    } catch (error) {
      setDeleteError(
        error instanceof Error &&
          error.message.includes('Alasan penghapusan')
          ? error.message
          : 'Gagal menghapus akun guru. Periksa koneksi internet Anda dan coba kembali.',
      );
    } finally {
      setIsDeletingUser(false);
    }
  };

  const handleLogoutClick = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await onLogout();
    } catch {
      setToast({
        type: 'error',
        text: 'Gagal keluar dari sesi admin. Silakan coba lagi.',
      });
      setIsLoggingOut(false);
    }
  };

  const tabItems: { id: AdminViewTab; label: string; count?: number }[] = [
    { id: 'pending', label: 'Menunggu', count: counts.pending },
    { id: 'all', label: 'Semua', count: counts.all },
    { id: 'active', label: 'Aktif', count: counts.active },
    { id: 'rejected', label: 'Ditolak', count: counts.rejected },
    { id: 'blocked', label: 'Diblokir', count: counts.blocked },
    { id: 'history', label: 'Riwayat Aktivitas', count: historyEntries.length },
  ];

  return (
    <div className="min-h-dvh w-full bg-bg-page text-heading">
      <header className="sticky top-0 z-20 bg-bg-surface/95 backdrop-blur border-b border-border-card">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <MadrasahLogo compact />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-heading truncate">
                  Manajemen Akun Guru
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-mint text-on-mint text-[11px] font-extrabold">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Admin Utama</span>
                </span>
              </div>
              <p className="text-xs sm:text-sm font-semibold text-text-muted truncate">
                APSEN · MA Biharul Ulum Ma&apos;arif ({adminProfile.email})
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isLoggingOut}
            onClick={handleLogoutClick}
            className="h-10 px-4 rounded-xl bg-bg-page hover:bg-border-card/60 border border-border-input text-sm font-extrabold text-heading inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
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
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {toast && (
          <div
            role="status"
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
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Menu Utama Admin: Akun Guru, Absensi, Pengaturan */}
        <nav
          aria-label="Menu utama halaman admin"
          className="bg-bg-surface rounded-2xl border border-border-card p-1.5 inline-flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            aria-pressed={mainTab === 'akun'}
            onClick={() => setMainTab('akun')}
            className={`h-10 px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mainTab === 'akun'
                ? 'bg-primary text-on-primary'
                : 'text-text-muted hover:text-heading hover:bg-bg-page'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Akun Guru</span>
          </button>
          <button
            type="button"
            aria-pressed={mainTab === 'absensi'}
            onClick={() => setMainTab('absensi')}
            className={`h-10 px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mainTab === 'absensi'
                ? 'bg-primary text-on-primary'
                : 'text-text-muted hover:text-heading hover:bg-bg-page'
            }`}
          >
            <CalendarCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Absensi</span>
          </button>
          <button
            type="button"
            aria-pressed={mainTab === 'pengaturan'}
            onClick={() => setMainTab('pengaturan')}
            className={`h-10 px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mainTab === 'pengaturan'
                ? 'bg-primary text-on-primary'
                : 'text-text-muted hover:text-heading hover:bg-bg-page'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Pengaturan</span>
          </button>
        </nav>

        {mainTab === 'pengaturan' ? (
          <AdminSettingsTab
            adminUid={adminProfile.uid}
            adminEmail={adminProfile.email}
            isSessionActive={canSubscribeAdminData}
          />
        ) : mainTab === 'absensi' ? (
          <AdminAbsensiRecapTab
            adminUid={adminProfile.uid}
            adminEmail={adminProfile.email}
            teachers={teachers}
            isTeachersLoading={isTeachersLoading}
            hasTeachersError={Boolean(teachersError)}
            isSessionActive={canSubscribeAdminData}
          />
        ) : (
          <>
            {/* Ringkasan Metrik Status */}
            <section
              aria-label="Ringkasan status akun guru"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
            >
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={`text-left rounded-2xl border p-4 bg-bg-surface transition-all cursor-pointer ${
              activeTab === 'pending'
                ? 'border-primary ring-2 ring-primary/15'
                : 'border-border-card hover:border-border-input'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
                Menunggu
              </span>
              <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-heading tabular-nums">
              {counts.pending}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-text-muted">
              Perlu ditinjau manual
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`text-left rounded-2xl border p-4 bg-bg-surface transition-all cursor-pointer ${
              activeTab === 'active'
                ? 'border-primary ring-2 ring-primary/15'
                : 'border-border-card hover:border-border-input'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
                Aktif
              </span>
              <UserCheck className="w-4 h-4 text-success" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-heading tabular-nums">
              {counts.active}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-text-muted">
              Akun guru disetujui
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('rejected')}
            className={`text-left rounded-2xl border p-4 bg-bg-surface transition-all cursor-pointer ${
              activeTab === 'rejected'
                ? 'border-primary ring-2 ring-primary/15'
                : 'border-border-card hover:border-border-input'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
                Ditolak
              </span>
              <XCircle className="w-4 h-4 text-error" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-heading tabular-nums">
              {counts.rejected}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-text-muted">
              Menunggu perbaikan guru
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('blocked')}
            className={`text-left rounded-2xl border p-4 bg-bg-surface transition-all cursor-pointer ${
              activeTab === 'blocked'
                ? 'border-primary ring-2 ring-primary/15'
                : 'border-border-card hover:border-border-input'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
                Diblokir
              </span>
              <Ban className="w-4 h-4 text-slate-600" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl sm:text-3xl font-extrabold text-heading tabular-nums">
              {counts.blocked}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-text-muted">
              Akses ditutup permanen
            </p>
          </button>
        </section>

        {/* Kontrol Filter & Pencarian */}
        <section className="bg-bg-surface rounded-2xl border border-border-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filter status akun guru"
              className="flex flex-wrap items-center gap-1.5"
            >
              {tabItems.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`h-9 px-3.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-primary text-on-primary'
                        : 'bg-bg-page text-text-muted hover:text-heading hover:bg-border-card/60'
                    }`}
                  >
                    {tab.id === 'history' && (
                      <History className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{tab.label}</span>
                    {typeof tab.count === 'number' && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[11px] tabular-nums ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-white text-heading border border-border-card'
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full md:w-72">
              <Search
                className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'history'
                    ? 'Cari nama, email, atau alasan...'
                    : 'Cari nama atau email guru...'
                }
                aria-label="Cari akun guru"
                className="w-full h-10 pl-10 pr-3 rounded-xl border border-border-input bg-bg-page/60 text-sm font-semibold text-heading placeholder:text-text-placeholder focus:outline-none focus:border-primary focus:bg-bg-surface"
              />
            </div>
          </div>

          {activeTab !== 'history' ? (
            <>
              {teachersError && (
                <div
                  role="alert"
                  className="flex items-center gap-2.5 rounded-xl border border-error-border bg-error-bg px-4 py-3 text-sm font-semibold text-error"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{teachersError}</span>
                </div>
              )}

              {isTeachersLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-text-muted">
                  <Loader2
                    className="w-6 h-6 animate-spin motion-safe-spin text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-bold">
                    Memuat daftar pendaftaran guru...
                  </p>
                </div>
              ) : filteredTeachers.length === 0 ? (
                <div className="py-12 px-4 text-center rounded-xl border border-dashed border-border-input bg-bg-page/45">
                  <Users
                    className="w-8 h-8 text-text-muted mx-auto"
                    aria-hidden="true"
                  />
                  <h2 className="mt-3 text-base font-extrabold text-heading">
                    {searchQuery.trim()
                      ? 'Tidak ada guru yang cocok dengan pencarian'
                      : activeTab === 'pending'
                        ? 'Tidak ada pendaftaran menunggu persetujuan'
                        : 'Belum ada data akun guru pada kategori ini'}
                  </h2>
                  <p className="mt-1 text-sm font-semibold text-text-muted">
                    {searchQuery.trim()
                      ? 'Coba ubah kata kunci pencarian nama atau email.'
                      : activeTab === 'pending' && counts.all > 0
                        ? 'Pendaftar baru akan langsung muncul di sini secara otomatis.'
                        : 'Akun guru akan tampil di sini setelah guru mendaftar dengan Google.'}
                  </p>
                  {activeTab === 'pending' && counts.all > 0 && !searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('all')}
                      className="mt-4 h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-extrabold cursor-pointer hover:bg-primary-hover"
                    >
                      Lihat Semua Akun ({counts.all})
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Tampilan Desktop (Tabel) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-border-card text-xs font-extrabold uppercase tracking-wider text-text-muted">
                          <th className="py-3 pr-4">Nama &amp; Email Guru</th>
                          <th className="py-3 px-4">Tanggal Daftar</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 pl-4 text-right">Aksi Admin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-card/80 text-sm">
                        {filteredTeachers.map((teacher) => {
                          const actions = getVisibleAdminCardActions(
                            teacher,
                            adminProfile.uid,
                          );
                          return (
                            <tr
                              key={teacher.docId ?? teacher.uid}
                              className="hover:bg-bg-page/55 transition-colors"
                            >
                              <td className="py-3.5 pr-4 align-top">
                                <p className="font-extrabold text-heading">
                                  {teacher.namaLengkap ||
                                    teacher.email ||
                                    'Guru Terdaftar'}
                                </p>
                                <p className="text-xs font-semibold text-text-muted break-all">
                                  {teacher.email}
                                </p>
                                {teacher.statusReason?.trim() &&
                                  (teacher.status === 'rejected' ||
                                    teacher.status === 'blocked') && (
                                    <p className="mt-1.5 text-xs font-semibold text-error bg-error-bg/60 border border-error-border/70 rounded-lg px-2.5 py-1 inline-block max-w-md">
                                      Alasan: {teacher.statusReason}
                                    </p>
                                  )}
                              </td>
                              <td className="py-3.5 px-4 align-top whitespace-nowrap text-xs font-semibold text-text-muted tabular-nums">
                                {formatFirestoreDateTime(teacher.createdAt)}
                              </td>
                              <td className="py-3.5 px-4 align-top">
                                <StatusTag status={teacher.status} />
                              </td>
                              <td className="py-3.5 pl-4 align-top">
                                <div className="flex items-center justify-end gap-2 flex-wrap">
                                  {actions.canApprove && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openActionDialog(teacher, 'approve')
                                      }
                                      className="h-9 px-3 rounded-xl bg-success hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <CheckCircle2
                                        className="w-3.5 h-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Setujui</span>
                                    </button>
                                  )}

                                  {actions.canReject && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openActionDialog(teacher, 'reject')
                                      }
                                      className="h-9 px-3 rounded-xl bg-error-bg hover:bg-red-100 border border-error-border text-error text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <XCircle
                                        className="w-3.5 h-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Tolak</span>
                                    </button>
                                  )}

                                  {actions.canReactivate && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openActionDialog(teacher, 'reactivate')
                                      }
                                      className="h-9 px-3 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <RotateCcw
                                        className="w-3.5 h-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Aktifkan Kembali</span>
                                    </button>
                                  )}

                                  {actions.canViewHistory && (
                                    <button
                                      type="button"
                                      onClick={() => setHistoryModalUser(teacher)}
                                      className="h-9 px-3 rounded-xl bg-bg-page hover:bg-border-card/60 border border-border-input text-heading text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <History
                                        className="w-3.5 h-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Riwayat</span>
                                    </button>
                                  )}

                                  {actions.canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => openDeleteDialog(teacher)}
                                      className="h-9 px-3 rounded-xl bg-error-bg hover:bg-red-100 border border-error-border text-error text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <Trash2
                                        className="w-3.5 h-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Hapus</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Tampilan Mobile (Kartu Vertikal) */}
                  <div className="md:hidden space-y-3">
                    {filteredTeachers.map((teacher) => {
                      const actions = getVisibleAdminCardActions(
                        teacher,
                        adminProfile.uid,
                      );
                      return (
                        <article
                          key={teacher.docId ?? teacher.uid}
                          className="rounded-2xl border border-border-card bg-bg-page/45 p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h2 className="text-[15px] font-extrabold text-heading">
                                {teacher.namaLengkap ||
                                  teacher.email ||
                                  'Guru Terdaftar'}
                              </h2>
                              <p className="text-xs font-semibold text-text-muted break-all">
                                {teacher.email}
                              </p>
                            </div>
                            <StatusTag status={teacher.status} />
                          </div>

                          <p className="text-xs font-semibold text-text-muted tabular-nums">
                            Terdaftar: {formatFirestoreDateTime(teacher.createdAt)}
                          </p>

                          {teacher.statusReason?.trim() &&
                            (teacher.status === 'rejected' ||
                              teacher.status === 'blocked') && (
                              <p className="text-xs font-semibold text-error bg-error-bg border border-error-border rounded-xl px-3 py-2">
                                Alasan: {teacher.statusReason}
                              </p>
                            )}

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            {actions.canApprove && (
                              <button
                                type="button"
                                onClick={() =>
                                  openActionDialog(teacher, 'approve')
                                }
                                className="h-10 px-3 rounded-xl bg-success hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>Setujui</span>
                              </button>
                            )}

                            {actions.canReject && (
                              <button
                                type="button"
                                onClick={() =>
                                  openActionDialog(teacher, 'reject')
                                }
                                className="h-10 px-3 rounded-xl bg-error-bg hover:bg-red-100 border border-error-border text-error text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <XCircle
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>Tolak</span>
                              </button>
                            )}

                            {actions.canReactivate && (
                              <button
                                type="button"
                                onClick={() =>
                                  openActionDialog(teacher, 'reactivate')
                                }
                                className="h-10 px-3 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <RotateCcw
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>Aktifkan Kembali</span>
                              </button>
                            )}

                            {actions.canViewHistory && (
                              <button
                                type="button"
                                onClick={() => setHistoryModalUser(teacher)}
                                className="h-10 px-3 rounded-xl bg-bg-surface hover:bg-border-card/50 border border-border-input text-heading text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Riwayat</span>
                              </button>
                            )}

                            {actions.canDelete && (
                              <button
                                type="button"
                                onClick={() => openDeleteDialog(teacher)}
                                className="h-10 px-3 rounded-xl bg-error-bg hover:bg-red-100 border border-error-border text-error text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Trash2
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          ) : (
            /* Tab Riwayat Aktivitas Global */
            <div>
              {historyError && (
                <div
                  role="alert"
                  className="mb-3 flex items-center gap-2.5 rounded-xl border border-error-border bg-error-bg px-4 py-3 text-sm font-semibold text-error"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{historyError}</span>
                </div>
              )}

              {isHistoryLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-text-muted">
                  <Loader2
                    className="w-6 h-6 animate-spin motion-safe-spin text-primary"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-bold">
                    Memuat riwayat perubahan status...
                  </p>
                </div>
              ) : filteredHistory.length === 0 ? (
                <div className="py-12 px-4 text-center rounded-xl border border-dashed border-border-input bg-bg-page/45">
                  <History
                    className="w-8 h-8 text-text-muted mx-auto"
                    aria-hidden="true"
                  />
                  <h2 className="mt-3 text-base font-extrabold text-heading">
                    Belum ada riwayat perubahan status
                  </h2>
                  <p className="mt-1 text-sm font-semibold text-text-muted">
                    Setiap pendaftaran dan perubahan status akun guru akan tercatat di sini.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {filteredHistory.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-2xl border border-border-card bg-bg-page/45 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-bg-surface border border-border-card text-heading">
                            {getActionLabel(entry.actionType)}
                          </span>
                          <span className="text-sm font-extrabold text-heading">
                            {entry.targetName}
                          </span>
                          <span className="text-xs font-semibold text-text-muted break-all">
                            ({entry.targetEmail})
                          </span>
                        </div>
                        <p className="text-xs font-bold text-text-muted">
                          Status:{' '}
                          <span className="text-heading">
                            {getStatusLabel(entry.previousStatus)}
                          </span>{' '}
                          →{' '}
                          <span className="text-primary">
                            {getStatusLabel(entry.newStatus)}
                          </span>
                        </p>
                        {entry.reason && (
                          <p className="text-xs sm:text-sm font-semibold text-heading">
                            Catatan: {entry.reason}
                          </p>
                        )}
                        <p className="text-xs font-semibold text-text-muted">
                          Oleh: {entry.changedByEmail}
                        </p>
                      </div>
                      <time className="text-xs font-bold text-text-muted tabular-nums whitespace-nowrap shrink-0">
                        {formatFirestoreDateTime(entry.changedAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
          </>
        )}
      </main>

      {/* Dialog Konfirmasi Aksi Admin */}
      {actionDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="action-dialog-title"
          className="fixed inset-0 z-50 bg-heading/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-bg-surface rounded-[24px] border border-border-card p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="action-dialog-title"
                  className="text-lg font-extrabold text-heading"
                >
                  {actionDialog.action === 'approve'
                    ? 'Setujui Akun Guru'
                    : actionDialog.action === 'reject'
                      ? 'Tolak Pendaftaran Guru'
                      : actionDialog.action === 'block'
                        ? 'Blokir Akun Guru'
                        : 'Aktifkan Kembali Akun Guru'}
                </h2>
                <p className="mt-1 text-xs font-semibold text-text-muted">
                  {actionDialog.user.namaLengkap ||
                    actionDialog.user.email ||
                    'Guru Terdaftar'}{' '}
                  · {actionDialog.user.email}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={closeActionDialog}
                aria-label="Tutup dialog"
                className="p-1.5 rounded-xl hover:bg-bg-page text-text-muted cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleConfirmAction} className="mt-4 space-y-4">
              {actionDialog.action === 'block' && (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 leading-relaxed">
                  Guru yang diblokir tidak akan bisa masuk ke aplikasi dan tidak dapat mendaftar ulang dengan akun Google yang sama kecuali Anda mengaktifkannya kembali.
                </p>
              )}

              <div>
                <label
                  htmlFor="admin-action-reason"
                  className="block text-sm font-extrabold text-heading mb-1.5"
                >
                  {actionDialog.action === 'reject'
                    ? 'Alasan Penolakan (Wajib Diisi)'
                    : actionDialog.action === 'block'
                      ? 'Alasan Pemblokiran (Opsional)'
                      : 'Catatan Perubahan Status (Opsional)'}
                </label>
                <textarea
                  id="admin-action-reason"
                  rows={3}
                  maxLength={STATUS_REASON_MAX_LENGTH}
                  value={actionReason}
                  disabled={isSubmittingAction}
                  onChange={(e) => {
                    setActionReason(e.target.value);
                    if (actionReasonError) setActionReasonError('');
                  }}
                  placeholder={
                    actionDialog.action === 'reject'
                      ? 'Contoh: Mohon lengkapi gelar akademik Anda sesuai SK mengajar.'
                      : actionDialog.action === 'block'
                        ? 'Contoh: Akun tidak lagi aktif mengajar di madrasah.'
                        : 'Tambahkan catatan singkat jika diperlukan...'
                  }
                  className={`w-full rounded-2xl border-2 px-3.5 py-2.5 text-sm font-semibold text-heading placeholder:text-text-placeholder focus:outline-none ${
                    actionReasonError
                      ? 'border-error focus:border-error'
                      : 'border-border-input focus:border-primary'
                  }`}
                />
                {actionReasonError && (
                  <p
                    role="alert"
                    className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-error"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{actionReasonError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmittingAction}
                  onClick={closeActionDialog}
                  className="h-10 px-4 rounded-xl bg-bg-page hover:bg-border-card/60 border border-border-input text-sm font-extrabold text-heading cursor-pointer disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAction}
                  className={`h-10 px-5 rounded-xl text-sm font-extrabold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 ${
                    actionDialog.action === 'reject'
                      ? 'bg-error hover:bg-red-800'
                      : actionDialog.action === 'block'
                        ? 'bg-slate-800 hover:bg-slate-900'
                        : 'bg-primary hover:bg-primary-hover'
                  }`}
                >
                  {isSubmittingAction && (
                    <Loader2
                      className="w-4 h-4 animate-spin motion-safe-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {isSubmittingAction
                      ? 'Menyimpan...'
                      : actionDialog.action === 'approve'
                        ? 'Ya, Setujui Akun'
                        : actionDialog.action === 'reject'
                          ? 'Kirim Penolakan'
                          : actionDialog.action === 'block'
                            ? 'Ya, Blokir Akun'
                            : 'Ya, Aktifkan Kembali'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Riwayat Perubahan Status Per Guru */}
      {historyModalUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
          className="fixed inset-0 z-50 bg-heading/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg max-h-[85dvh] flex flex-col bg-bg-surface rounded-[24px] border border-border-card shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border-card flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  id="history-modal-title"
                  className="text-lg font-extrabold text-heading truncate"
                >
                  Riwayat Status Akun
                </h2>
                <p className="text-xs font-semibold text-text-muted truncate">
                  {historyModalUser.namaLengkap ||
                    historyModalUser.email ||
                    'Guru Terdaftar'}{' '}
                  · {historyModalUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalUser(null)}
                aria-label="Tutup riwayat"
                className="p-1.5 rounded-xl hover:bg-bg-page text-text-muted cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-3">
              {selectedUserHistory.length === 0 ? (
                <div className="py-8 text-center text-sm font-semibold text-text-muted">
                  Belum ada catatan perubahan status untuk akun ini (kemungkinan akun dibuat sebelum pencatatan riwayat diaktifkan).
                </div>
              ) : (
                selectedUserHistory.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-border-card bg-bg-page/55 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-bg-surface border border-border-card text-heading">
                        {getActionLabel(entry.actionType)}
                      </span>
                      <time className="text-xs font-bold text-text-muted tabular-nums">
                        {formatFirestoreDateTime(entry.changedAt)}
                      </time>
                    </div>
                    <p className="text-xs font-bold text-text-muted">
                      {getStatusLabel(entry.previousStatus)} →{' '}
                      <span className="text-primary">
                        {getStatusLabel(entry.newStatus)}
                      </span>
                    </p>
                    {entry.reason && (
                      <p className="text-xs sm:text-sm font-semibold text-heading">
                        Alasan: {entry.reason}
                      </p>
                    )}
                    <p className="text-[11px] font-semibold text-text-muted">
                      Diubah oleh: {entry.changedByEmail}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Hapus Akun Guru */}
      {deleteDialogUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 bg-heading/45 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-bg-surface rounded-[24px] border border-border-card p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-error-bg border border-error-border text-error flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="delete-dialog-title"
                    className="text-lg font-extrabold text-heading"
                  >
                    Hapus Akun Guru
                  </h2>
                  <p className="mt-0.5 text-xs font-semibold text-text-muted">
                    Konfirmasi penghapusan akun aktif
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={closeDeleteDialog}
                aria-label="Tutup dialog hapus"
                className="p-1.5 rounded-xl hover:bg-bg-page text-text-muted cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <dl className="mt-4 rounded-xl border border-border-card bg-bg-page/70 px-3.5 py-3 space-y-1.5 text-xs sm:text-sm">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Nama Lengkap Guru
                </dt>
                <dd className="font-extrabold text-heading break-words">
                  {deleteDialogUser.namaLengkap || 'Guru Terdaftar'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Email Google
                </dt>
                <dd className="font-semibold text-heading break-all">
                  {deleteDialogUser.email}
                </dd>
              </div>
            </dl>

            <form onSubmit={handleConfirmDelete} noValidate className="mt-4 space-y-4">
              <p className="rounded-xl border border-error-border bg-error-bg/70 px-3.5 py-3 text-xs sm:text-sm font-semibold text-error leading-relaxed">
                Akun guru atas nama{' '}
                <strong className="font-extrabold">
                  {deleteDialogUser.namaLengkap || 'Guru Terdaftar'}
                </strong>{' '}
                ({deleteDialogUser.email}) akan dihapus permanen dari Apsen beserta riwayat statusnya. Guru bisa mendaftar ulang dengan akun Google yang sama.
              </p>

              <div>
                <label
                  htmlFor="admin-delete-reason"
                  className="block text-sm font-extrabold text-heading mb-1.5"
                >
                  Alasan Penghapusan (Wajib Diisi)
                </label>
                <textarea
                  id="admin-delete-reason"
                  rows={3}
                  required
                  maxLength={STATUS_REASON_MAX_LENGTH}
                  value={deleteReason}
                  disabled={isDeletingUser}
                  aria-invalid={Boolean(deleteReasonError)}
                  aria-describedby={
                    deleteReasonError ? 'admin-delete-reason-error' : undefined
                  }
                  onChange={(e) => {
                    setDeleteReason(e.target.value);
                    if (deleteReasonError) setDeleteReasonError('');
                    if (deleteError) setDeleteError('');
                  }}
                  placeholder="Contoh: Guru sudah mutasi atau tidak lagi bertugas di madrasah."
                  className={`w-full rounded-2xl border-2 px-3.5 py-2.5 text-sm font-semibold text-heading placeholder:text-text-placeholder focus:outline-none ${
                    deleteReasonError
                      ? 'border-error focus:border-error'
                      : 'border-border-input focus:border-primary'
                  }`}
                />
                {deleteReasonError && (
                  <p
                    id="admin-delete-reason-error"
                    role="alert"
                    className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-error"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{deleteReasonError}</span>
                  </p>
                )}
              </div>

              {deleteError && (
                <p
                  role="alert"
                  className="flex items-center gap-1.5 rounded-xl border border-error-border bg-error-bg px-3.5 py-2.5 text-xs font-semibold text-error"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{deleteError}</span>
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isDeletingUser}
                  onClick={closeDeleteDialog}
                  className="h-10 px-4 rounded-xl bg-bg-page hover:bg-border-card/60 border border-border-input text-sm font-extrabold text-heading cursor-pointer disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isDeletingUser || !deleteReason.trim()}
                  className="h-10 px-5 rounded-xl bg-error hover:bg-red-800 text-sm font-extrabold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isDeletingUser && (
                    <Loader2
                      className="w-4 h-4 animate-spin motion-safe-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>{isDeletingUser ? 'Menghapus...' : 'Ya, Hapus'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
