/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import Dashboard from './components/Dashboard';
import LoginPage from './components/LoginPage';

const SESSION_KEY = 'apsen_user_nama';

function readStoredUser(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export default function App() {
  const [loggedInNama, setLoggedInNama] = useState<string | null>(readStoredUser);

  const handleLoginSuccess = (nama: string) => {
    try {
      sessionStorage.setItem(SESSION_KEY, nama);
    } catch {
      // Ignore storage errors in restricted environments
    }
    setLoggedInNama(nama);
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors in restricted environments
    }
    setLoggedInNama(null);
  };

  if (loggedInNama) {
    return <Dashboard nama={loggedInNama} onLogout={handleLogout} />;
  }

  return <LoginPage onLoginSuccess={handleLoginSuccess} />;
}
