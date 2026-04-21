import { initializeApp } from "firebase/app";
import { getFirestore, enableIndexedDbPersistence } from "firebase/firestore";

// 👉 SUBSTITUA pelo objeto copiado do Firebase Console
// Project Settings → Your apps → Web app → SDK setup
const firebaseConfig = {
  apiKey: "AIzaSyAfi4i27Hi0Hvb58I9uKgC8Upg3LaRDPdI",

  authDomain: "smartshoppinglist-efc2f.firebaseapp.com",

  projectId: "smartshoppinglist-efc2f",

  storageBucket: "smartshoppinglist-efc2f.firebasestorage.app",

  messagingSenderId: "6199102989",

  appId: "1:6199102989:web:60d1565522e00bdb198f44",
};

export const isFirebaseConfigured =
  firebaseConfig.apiKey !== "AIzaSyAfi4i27Hi0Hvb58I9uKgC8Upg3LaRDPdI" &&
  Boolean(firebaseConfig.projectId) &&
  firebaseConfig.projectId !== "smartshoppinglist-efc2f";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

// Persistência offline (IndexedDB). Falha silenciosamente em múltiplas abas
// ou navegadores sem suporte — o app continua funcionando online.
if (isFirebaseConfigured && typeof window !== "undefined") {
  enableIndexedDbPersistence(db).catch((err) => {
    console.warn(
      "Firestore offline persistence indisponível:",
      err.code ?? err,
    );
  });
}
