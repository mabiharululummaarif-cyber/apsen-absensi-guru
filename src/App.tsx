/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { AlertCircle, LogOut, RefreshCw } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import AdminAccountManagementPage from './components/AdminAccountManagementPage';
import Dashboard from './components/Dashboard';
import ErrorBoundary from './components/ErrorBoundary';
import LoginPage, {
  getGoogleLoginError,
  type LoginErrorInfo,
} from './components/LoginPage';
import MadrasahLogo from './components/MadrasahLogo';
import TeacherOnboardingPage from './components/TeacherOnboardingPage';
import TeacherStatusPage from './components/TeacherStatusPage';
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
  findLegacyUserProfile,
  isPrimaryAdminEmail,
  mapUserSnapshotData,
  resolvePrimaryAdminDisplayName,
  syncPrimaryAdminRole,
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
  const [isSigningOut, setIsSigningOut] = useState(false);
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
        setIsSigningOut(false);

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
    if (!isAuthReady || !user || isSigningOut) return;

    let isCancelled = false;
    let unsubscribeLegacy: (() => void) | null = null;
    setIsProfileLoading(true);
    setProfileError('');

    const userPath = `users/${user.uid}`;
    const unsubscribePrimary = onSnapshot(
      doc(db, 'users', user.uid),
      async (snapshot) => {
        if (isCancelled) return;

        if (snapshot.exists()) {
          if (unsubscribeLegacy) {
            unsubscribeLegacy();
            unsubscribeLegacy = null;
          }
          setProfile(
            mapUserSnapshotData(
              snapshot.id,
              snapshot.data() as Record<string, unknown>,
              user.email ?? '',
            ),
          );
          setIsProfileLoading(false);
          return;
        }

        // Jika dokumen langsung di users/{uid} belum ditemukan, periksa dokumen lama (read-only) berdasar uid/email
        try {
          const legacyProfile = await findLegacyUserProfile(
            user.uid,
            user.email,
            user.emailVerified,
          );
          if (isCancelled) return;

          if (legacyProfile && legacyProfile.docId) {
            setProfile(legacyProfile);
            setIsProfileLoading(false);

            if (!unsubscribeLegacy) {
              const legacyDocId = legacyProfile.docId;
              unsubscribeLegacy = onSnapshot(
                doc(db, 'users', legacyDocId),
                (legacySnap) => {
                  if (isCancelled) return;
                  if (legacySnap.exists()) {
                    setProfile(
                      mapUserSnapshotData(
                        legacySnap.id,
                        legacySnap.data() as Record<string, unknown>,
                        user.email ?? '',
                      ),
                    );
                  } else {
                    setProfile(null);
                  }
                },
                (legacyError) => {
                  if (isCancelled || !auth.currentUser) return;
                  const code =
                    typeof legacyError === 'object' &&
                    legacyError !== null &&
                    'code' in legacyError
                      ? String((legacyError as { code?: unknown }).code)
                      : '';
                  if (code === 'permission-denied' || code === 'not-found') {
                    if (unsubscribeLegacy) {
                      unsubscribeLegacy();
                      unsubscribeLegacy = null;
                    }
                    setProfile(null);
                    setIsProfileLoading(false);
                  } else {
                    setIsProfileLoading(false);
                    setProfileError(
                      'Gagal memuat profil akun dari server. Periksa koneksi internet lalu coba lagi.',
                    );
                  }
                },
              );
            }
          } else {
            setProfile(null);
            setIsProfileLoading(false);
          }
        } catch (error) {
          if (isCancelled) return;
          const code =
            typeof error === 'object' && error !== null && 'code' in error
              ? String((error as { code?: unknown }).code)
              : '';
          if (code === 'permission-denied') {
            setProfile(null);
            setIsProfileLoading(false);
          } else {
            setIsProfileLoading(false);
            setProfileError(
              'Gagal memuat profil akun dari server. Periksa koneksi internet lalu coba lagi.',
            );
          }
        }
      },
      (error) => {
        if (isCancelled || !auth.currentUser) return;
        setIsProfileLoading(false);
        setProfileError(
          'Gagal memuat profil akun dari server. Periksa koneksi internet lalu coba lagi.',
        );
        try {
          handleFirestoreError(error, OperationType.GET, userPath);
        } catch {
          // Error terstruktur sudah dicatat di console oleh handleFirestoreError
        }
      },
    );

    return () => {
      isCancelled = true;
      unsubscribePrimary();
      if (unsubscribeLegacy) {
        unsubscribeLegacy();
      }
    };
  }, [isAuthReady, user, retryCount, isSigningOut]);

  useEffect(() => {
    if (!isAuthReady || !user || !profile || adminSetupError) return;
    if (!isPrimaryAdminEmail(user.email, user.emailVerified)) return;
    if (profile.role === 'admin' && profile.rawStatus === 'active') return;
    if (syncedAdminUidRef.current === user.uid) return;

    let isCancelled = false;
    syncedAdminUidRef.current = user.uid;
    void syncPrimaryAdminRole(user.uid, user.email, user.emailVerified).catch(
      () => {
        syncedAdminUidRef.current = null;
        if (!isCancelled) {
          setAdminSetupError(
            'Akun admin belum bisa disiapkan. Periksa internet lalu coba lagi.',
          );
        }
      },
    );

    return () => {
      isCancelled = true;
    };
  }, [isAuthReady, user, profile, adminSetupError, adminSetupRetryCount]);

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
            'Akun admin belum bisa disiapkan. Periksa internet lalu coba lagi.',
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
    setIsSigningOut(true);
    syncedAdminUidRef.current = null;
    adminSetupInFlightRef.current = false;
    setAdminSetupError('');
    setRedirectAuthError(null);
    consumeRedirectAuthPending();

    // Hentikan seluruh listener Firestore aktif terlebih dahulu sebelum signOut menghapus kredensial
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 50);
    });

    try {
      await signOut(auth);
    } catch (error) {
      setIsSigningOut(false);
      throw error;
    }
  };

  // Dokumen profil yang sudah ada di Firestore tidak boleh dianggap belum terdaftar meskipun namaLengkap belum terisi
  const hasExistingProfile = profile !== null;
  const resolvedTeacherProfile: UserProfile | null = profile
    ? {
        ...profile,
        namaLengkap:
          profile.namaLengkap.trim() ||
          user?.displayName?.trim() ||
          profile.email ||
          'Guru Terdaftar',
      }
    : null;

  const isPrimaryAdminAccount = Boolean(
    user && isPrimaryAdminEmail(user.email, user.emailVerified),
  );
  const isVerifiedPrimaryAdmin = Boolean(
    isPrimaryAdminAccount &&
      profile &&
      profile.role === 'admin' &&
      profile.status === 'active',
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
                  : 'Memuat status akun...'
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
          ) : isPrimaryAdminAccount && adminSetupError ? (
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
          ) : isPrimaryAdminAccount && !isVerifiedPrimaryAdmin ? (
            <LoadingScreen label="Menyiapkan halaman Admin..." />
          ) : isVerifiedPrimaryAdmin ? (
            <motion.div
              key="admin-management"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={VIEW_TRANSITION}
              className="min-h-dvh w-full"
            >
              <AdminAccountManagementPage
                adminProfile={profile!}
                isSessionActive={Boolean(user) && !isSigningOut}
                onLogout={handleLogout}
              />
            </motion.div>
          ) : !hasExistingProfile ? (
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
                initialDisplayName={user.displayName}
                onLogout={handleLogout}
              />
            </motion.div>
          ) : resolvedTeacherProfile!.status !== 'active' ? (
            <motion.div
              key="teacher-status"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={VIEW_TRANSITION}
              className="min-h-dvh w-full"
            >
              <TeacherStatusPage
                profile={resolvedTeacherProfile!}
                actorUid={user.uid}
                onRefreshStatus={() => setRetryCount((prev) => prev + 1)}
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
                profile={resolvedTeacherProfile!}
                isSessionActive={Boolean(user) && !isSigningOut}
                onLogout={handleLogout}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </ErrorBoundary>
  );
}
