import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

// Inisialisasi Firebase App dan Auth (Email/Password) tanpa Firestore
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
