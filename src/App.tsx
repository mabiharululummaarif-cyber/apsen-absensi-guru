/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import Dashboard from './components/Dashboard';
import LoginPage from './components/LoginPage';
import { auth } from './firebase';

// Ambil bagian depan email sebagai nama sementara hingga profil guru tersedia
function getNamaSementara(email: string | null): string {
  if (!email) return 'Guru';
  const localPart = email.split('@')[0]?.trim();
  return localPart || 'Guru';
}

const VIEW_TRANSITION = {
  duration: 0.24,
  ease: [0.16, 1, 0.3, 1] as const,
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);

  useEffect(() => {
    // Dengarkan status autentikasi langsung dari Firebase Auth
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  const handleLogout = async () => {
    await signOut(auth);
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {!isAuthReady ? (
          <motion.main
            key="loading"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="min-h-dvh w-full bg-[#FAF8F8] flex items-center justify-center px-4"
          >
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center gap-4 text-center"
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="w-10 h-10 rounded-xl bg-[#7A1C24] text-white flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(122,28,36,0.3)]"
                  aria-hidden="true"
                >
                  <span className="font-[family-name:var(--font-display)] text-lg font-bold leading-none">
                    A
                  </span>
                </div>
                <span className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-[#1F1718]">
                  Apsen
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <div
                  className="w-5 h-5 rounded-full border-2 border-[#E2CFD1] border-t-[#7A1C24] animate-spin motion-safe-spin"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-[#5C4D4F]">Memuat...</p>
              </div>
            </div>
          </motion.main>
        ) : user ? (
          <motion.div
            key="dashboard"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={VIEW_TRANSITION}
          >
            <Dashboard
              nama={getNamaSementara(user.email)}
              onLogout={handleLogout}
            />
          </motion.div>
        ) : (
          <motion.div
            key="login"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={VIEW_TRANSITION}
          >
            <LoginPage />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
