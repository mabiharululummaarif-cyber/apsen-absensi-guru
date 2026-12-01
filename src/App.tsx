/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AlertCircle,
  Clock,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import Dashboard from './components/Dashboard';
import ErrorBoundary from './components/ErrorBoundary';
import LoginPage, {
  getGoogleLoginError,
  type LoginErrorInfo,
} from './components/LoginPage';
import MadrasahLogo from './components/MadrasahLogo';
import TeacherOnboardingPage from './components/TeacherOnboardingPage';
import {
  OperationType,
  auth,
  consumeRedirectAuthPending,
  db,
  ensureAuthPersistence,
  getGoogleRedirectOutcomeOnce,
  handleFirestoreError,
  hasRedirectAuthPending,
} from './firebase';
import {
  createUserProfile,
  isPrimaryAdminEmail,
  resolvePrimaryAdminDisplayName,
  syncPrimaryAdminRole,
  type AccountStatus,
  type UserProfile,
} from './services/userProfile';

const VIEW_TRANSITION = {
  duration: 0.22,
  ease: [0.16, 1, 0.3, 1] as const,
};

function LoadingScreen({ label = 'Memuat...' }: { label?: string }) {
  return (
    <motion.main
      key="loading"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="min-h-dvh w-full bg-bg-page flex items-center justify-center px-4"
    >
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center gap-4 text-center"
      >
        <MadrasahLogo />

        <div className="flex items-center gap-2.5">
          <div
            className="w-5 h-5 rounded-full border-2 border-border-card border-t-primary animate-spin motion-safe-spin"
            aria-hidden="true"
          />
          <p className="text-base font-extrabold text-heading">{label}</p>
        </div>
      </div>
    </motion.main>
  );
}

function parseAccountStatus(value: unknown): AccountStatus {
  if (value === 'aktif') return 'aktif';
  if (value === 'nonaktif') return 'nonaktif';
  return 'menunggu';
}

function AccountStatusScreen({
  status,
  onLogout,
}: {
  status: 'menunggu' | 'nonaktif';
  onLogout: () => Promise<void>;
}) {
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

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

  const isPending = status === 'menunggu';

  return (
    <main className="min-h-dvh w-full bg-bg-page flex items-center justify-center px-4 py-8 sm:px-6">
      <section
        aria-labelledby="account-status-title"
        className="w-full max-w-[420px] bg-bg-surface rounded-[28px] border-2 border-border-card px-6 py-9 sm:px-8 sm:py-10 text-center shadow-[0_14px_34px_-18px_rgba(11,42,91,0.16)]"
      >
        <div
          className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${
            isPending
              ? 'bg-mint text-on-mint'
              : 'bg-error-bg border border-error-border text-error'
          }`}
        >
          {isPending ? (
            <Clock className="w-7 h-7" aria-hidden="true" />
          ) : (
            <ShieldAlert className="w-7 h-7" aria-hidden="true" />
          )}
        </div>

        <h1
          id="account-status-title"
          className="mt-5 text-xl sm:text-[22px] font-extrabold tracking-tight text-heading leading-snug"
        >
          {isPending
            ? 'Akun kamu menunggu persetujuan admin'
            : 'Akun kamu sedang dinonaktifkan'}
        </h1>

        {logoutError && (
          <p
            role="alert"
            className="mt-4 flex items-center justify-center gap-2 rounded-2xl border-2 border-error-border bg-error-bg px-3.5 py-2.5 text-[15px] font-semibold text-error"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{logoutError}</span>
          </p>
        )}

        <div className="mt-7">
          <button
            type="button"
            disabled={isLoggingOut}
            onClick={handleLogoutClick}
            className="w-full h-[52px] rounded-full bg-bg-page hover:bg-border-card/50 border-2 border-border-input text-heading text-base font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {isLoggingOut ? (
              <Loader2 className="w-5 h-5 animate-spin motion-safe-spin" aria-hidden="true" />
            ) : (
              <LogOut className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{isLoggingOut ? 'Keluar...' : 'Keluar'}</span>
          </button>
        </div>
      </section>
    </main>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [adminSetupError, setAdminSetupError] = useState('');
  const [adminSetupRetryCount, setAdminSetupRetryCount] = useState(0);
  const [redirectAuthError, setRedirectAuthError] =
    useState<LoginErrorInfo | null>(null);
  const [hasPendingRedirectOnBoot] = useState(() => hasRedirectAuthPending());
  const syncedAdminUidRef = useRef<string | null>(null);
  const adminSetupInFlightRef = useRef(false);

  useEffect(() => {
    let isMounted = true;
    let unsubscribe = () => {};
    let hasResolvedInitialAuth = false;

    const initAuth = async () => {
      // Pastikan persistensi lokal aktif dan hasil redirect mobile/PWA diproses sebelum onAuthStateChanged
      await ensureAuthPersistence();
      const redirectOutcome = await getGoogleRedirectOutcomeOnce();

      if (!isMounted) return;

      unsubscribe = onAuthStateChanged(auth, (currentUser) => {
        if (!hasResolvedInitialAuth) {
          hasResolvedInitialAuth = true;

          if (currentUser || redirectOutcome.result?.user) {
            setRedirectAuthError(null);
          } else if (redirectOutcome.error) {
            setRedirectAuthError(getGoogleLoginError(redirectOutcome.error));
          } else if (redirectOutcome.wasPendingRedirect) {
            setRedirectAuthError({
              message:
                'Proses login belum selesai atau dibatalkan. Silakan tekan tombol untuk mencoba kembali.',
              canRetry: true,
            });
          }
        }

        setUser(currentUser);
        setIsAuthReady(true);

        if (!currentUser) {
          setProfile(null);
          setIsProfileLoading(false);
          setProfileError('');
          setAdminSetupError('');
          adminSetupInFlightRef.current = false;
        } else {
          setRedirectAuthError(null);
          setIsProfileLoading(true);
          setProfileError('');
          setAdminSetupError('');
        }
      });
    };

    void initAuth();

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isAuthReady || !user) return;

    setIsProfileLoading(true);
    setProfileError('');

    const userPath = `users/${user.uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'users', user.uid),
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          setProfile({
            uid: typeof data.uid === 'string' ? data.uid : user.uid,
            namaLengkap:
              typeof data.namaLengkap === 'string' ? data.namaLengkap : '',
            email:
              typeof data.email === 'string'
                ? data.email
                : (user.email ?? ''),
            role: data.role === 'admin' ? 'admin' : 'guru',
            status: parseAccountStatus(data.status),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          });
        } else {
          setProfile(null);
        }
        setIsProfileLoading(false);
      },
      (error) => {
        setIsProfileLoading(false);
        setProfileError(
          'Gagal memuat profil guru dari server. Periksa koneksi internet lalu coba lagi.',
        );
        try {
          handleFirestoreError(error, OperationType.GET, userPath);
        } catch {
          // Error terstruktur sudah dicatat di console oleh handleFirestoreError
        }
      },
    );

    return () => unsubscribe();
  }, [isAuthReady, user, retryCount]);

  useEffect(() => {
    if (!isAuthReady || !user || !profile) return;
    if (!isPrimaryAdminEmail(user.email, user.emailVerified)) return;
    if (profile.role === 'admin' && profile.status === 'aktif') return;
    if (syncedAdminUidRef.current === user.uid) return;

    syncedAdminUidRef.current = user.uid;
    void syncPrimaryAdminRole(user.uid, user.email, user.emailVerified).catch(
      () => {
        // Error terstruktur sudah dicatat di console oleh handleFirestoreError
      },
    );
  }, [isAuthReady, user, profile]);

  useEffect(() => {
    if (!isAuthReady || !user || isProfileLoading || profileError) return;
    if (!isPrimaryAdminEmail(user.email, user.emailVerified)) return;
    if (profile !== null || adminSetupError || adminSetupInFlightRef.current) {
      return;
    }

    let isCancelled = false;
    adminSetupInFlightRef.current = true;

    const namaAdmin = resolvePrimaryAdminDisplayName(user.displayName);
    void createUserProfile(
      user.uid,
      user.email ?? '',
      namaAdmin,
      user.emailVerified,
    )
      .catch(() => {
        if (!isCancelled) {
          setAdminSetupError(
            'Akun belum bisa disiapkan. Periksa internet lalu coba lagi.',
          );
        }
      })
      .finally(() => {
        adminSetupInFlightRef.current = false;
      });

    return () => {
      isCancelled = true;
    };
  }, [
    isAuthReady,
    user,
    isProfileLoading,
    profileError,
    profile,
    adminSetupError,
    adminSetupRetryCount,
  ]);

  const handleLogout = async () => {
    syncedAdminUidRef.current = null;
    adminSetupInFlightRef.current = false;
    setAdminSetupError('');
    setRedirectAuthError(null);
    consumeRedirectAuthPending();
    await signOut(auth);
  };

  const hasSavedProfile = Boolean(profile && profile.namaLengkap.trim());
  const isPrimaryAdminAccount = Boolean(
    user && isPrimaryAdminEmail(user.email, user.emailVerified),
  );
  const isVerifiedPrimaryAdmin = Boolean(
    isPrimaryAdminAccount && profile && profile.role === 'admin',
  );

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AnimatePresence mode="wait">
          {!isAuthReady || (user && isProfileLoading) ? (
            <LoadingScreen
              label={
                !isAuthReady
                  ? hasPendingRedirectOnBoot
                    ? 'Menyelesaikan proses masuk...'
                    : 'Memuat...'
                  : 'Memuat profil guru...'
              }
            />
          ) : !user ? (
            <motion.div
              key="login"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={VIEW_TRANSITION}
              className="min-h-dvh w-full"
            >
              <LoginPage
                initialError={redirectAuthError}
                onClearError={() => setRedirectAuthError(null)}
              />
            </motion.div>
          ) : profileError ? (
            <motion.main
              key="profile-error"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={VIEW_TRANSITION}
              className="min-h-dvh w-full bg-bg-page flex items-center justify-center px-4 py-8"
            >
              <section
                role="alert"
                className="w-full max-w-[420px] bg-bg-surface rounded-[24px] border border-border-card px-6 py-8 text-center shadow-[0_14px_34px_-18px_rgba(11,42,91,0.16)]"
              >
                <div className="mx-auto w-12 h-12 rounded-2xl bg-error-bg border border-error-border flex items-center justify-center text-error">
                  <AlertCircle className="w-6 h-6" aria-hidden="true" />
                </div>
                <h1 className="mt-4 text-lg font-extrabold text-heading">
                  Gagal Memuat Profil
                </h1>
                <p className="mt-1.5 text-sm font-semibold text-text-muted">
                  {profileError}
                </p>
                <div className="mt-6 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setRetryCount((prev) => prev + 1)}
                    className="w-full h-[48px] rounded-full bg-primary hover:bg-primary-hover text-on-primary text-base font-extrabold flex items-center justify-center gap-2 shadow-[0_4px_0_var(--color-primary-shadow)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow)] transition-all duration-150 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    <span>Coba Lagi</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full h-[46px] rounded-full bg-bg-page hover:bg-border-card/50 border-2 border-border-input text-heading text-sm font-extrabold flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    <span>Keluar</span>
                  </button>
                </div>
              </section>
            </motion.main>
          ) : profile === null && isPrimaryAdminAccount && adminSetupError ? (
            <motion.main
              key="admin-setup-error"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={VIEW_TRANSITION}
              className="min-h-dvh w-full bg-bg-page flex items-center justify-center px-4 py-8"
            >
              <section
                role="alert"
                className="w-full max-w-[420px] bg-bg-surface rounded-[24px] border border-border-card px-6 py-8 text-center shadow-[0_14px_34px_-18px_rgba(11,42,91,0.16)]"
              >
                <div className="mx-auto w-12 h-12 rounded-2xl bg-error-bg border border-error-border flex items-center justify-center text-error">
                  <AlertCircle className="w-6 h-6" aria-hidden="true" />
                </div>
                <p className="mt-4 text-base font-extrabold text-heading leading-snug">
                  {adminSetupError}
                </p>
                <div className="mt-6 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAdminSetupError('');
                      setAdminSetupRetryCount((prev) => prev + 1);
                    }}
                    className="w-full h-[48px] rounded-full bg-primary hover:bg-primary-hover text-on-primary text-base font-extrabold flex items-center justify-center gap-2 shadow-[0_4px_0_var(--color-primary-shadow)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow)] transition-all duration-150 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    <span>Coba lagi</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full h-[46px] rounded-full bg-bg-page hover:bg-border-card/50 border-2 border-border-input text-heading text-sm font-extrabold flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    <span>Keluar</span>
                  </button>
                </div>
              </section>
            </motion.main>
          ) : profile === null && isPrimaryAdminAccount ? (
            <LoadingScreen label="Menyiapkan akun..." />
          ) : !hasSavedProfile ? (
            <motion.div
              key="onboarding"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={VIEW_TRANSITION}
              className="min-h-dvh w-full"
            >
              <TeacherOnboardingPage
                uid={user.uid}
                email={user.email ?? ''}
                emailVerified={user.emailVerified}
                onLogout={handleLogout}
              />
            </motion.div>
          ) : profile!.status !== 'aktif' ? (
            <motion.div
              key="account-status"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={VIEW_TRANSITION}
              className="min-h-dvh w-full"
            >
              <AccountStatusScreen
                status={profile!.status}
                onLogout={handleLogout}
              />
            </motion.div>
          ) : (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={VIEW_TRANSITION}
              className="min-h-dvh w-full"
            >
              <Dashboard
                nama={profile!.namaLengkap}
                isAdmin={isVerifiedPrimaryAdmin}
                onLogout={handleLogout}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </ErrorBoundary>
  );
}
