/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import Dashboard from './components/Dashboard';
import LoginPage from './components/LoginPage';
import MadrasahLogo from './components/MadrasahLogo';
import { auth } from './firebase';

// Ambil bagian depan email sebagai nama sementara hingga profil guru tersedia
function getNamaSementara(email: string | null): string {
  if (!email) return 'Guru';
  const localPart = email.split('@')[0]?.trim();
  return localPart || 'Guru';
}

const VIEW_TRANSITION = {
  duration: 0.22,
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
                <p className="text-base font-extrabold text-heading">Memuat...</p>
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
            className="min-h-dvh w-full"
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
            className="min-h-dvh w-full"
          >
            <LoginPage />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
