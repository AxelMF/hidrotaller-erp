import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

import { firebaseConfig as config, isFirebaseConfigured } from './firebaseConfig';

export { isFirebaseConfigured };

interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
}

let services: FirebaseServices | null = null;

export function getFirebase(): FirebaseServices {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase no está configurado. Defina las variables VITE_FIREBASE_* (ver .env.example).');
  }
  if (!services) {
    const app = initializeApp(config);
    services = { app, auth: getAuth(app), db: getFirestore(app), storage: getStorage(app) };
  }
  return services;
}
