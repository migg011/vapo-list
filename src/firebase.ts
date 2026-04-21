import { initializeApp } from 'firebase/app';
import { getFirestore, enableIndexedDbPersistence } from 'firebase/firestore';

// 👉 SUBSTITUA pelo objeto copiado do Firebase Console
// Project Settings → Your apps → Web app → SDK setup
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID",
};

export const isFirebaseConfigured =
  firebaseConfig.apiKey !== "YOUR_API_KEY" &&
  Boolean(firebaseConfig.projectId) &&
  firebaseConfig.projectId !== "YOUR_PROJECT_ID";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Persistência offline (IndexedDB). Falha silenciosamente em múltiplas abas
// ou navegadores sem suporte — o app continua funcionando online.
if (isFirebaseConfigured && typeof window !== 'undefined') {
  enableIndexedDbPersistence(db).catch((err) => {
    console.warn('Firestore offline persistence indisponível:', err.code ?? err);
  });
}
