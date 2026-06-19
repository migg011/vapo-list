import { initializeApp, getApps, FirebaseApp } from "firebase/app";
import { initializeFirestore, persistentLocalCache, persistentSingleTabManager, Firestore } from "firebase/firestore";
import { getAuth, Auth, connectAuthEmulator } from "firebase/auth";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";

const ENV_FIREBASE_API_KEY = import.meta.env.VITE_FIREBASE_API_KEY;
const ENV_FIREBASE_AUTH_DOMAIN = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
const ENV_FIREBASE_PROJECT_ID = import.meta.env.VITE_FIREBASE_PROJECT_ID;
const ENV_FIREBASE_STORAGE_BUCKET = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET;
const ENV_FIREBASE_MESSAGING_SENDER_ID = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID;
const ENV_FIREBASE_APP_ID = import.meta.env.VITE_FIREBASE_APP_ID;
const ENV_RECAPTCHA_SITE_KEY = import.meta.env.VITE_RECAPTCHA_SITE_KEY;

function validateFirebaseConfig(): { valid: boolean; missingKeys: string[] } {
  const missingKeys: string[] = [];
  if (!ENV_FIREBASE_API_KEY || ENV_FIREBASE_API_KEY.trim() === "") missingKeys.push("VITE_FIREBASE_API_KEY");
  if (!ENV_FIREBASE_AUTH_DOMAIN || ENV_FIREBASE_AUTH_DOMAIN.trim() === "") missingKeys.push("VITE_FIREBASE_AUTH_DOMAIN");
  if (!ENV_FIREBASE_PROJECT_ID || ENV_FIREBASE_PROJECT_ID.trim() === "") missingKeys.push("VITE_FIREBASE_PROJECT_ID");
  if (!ENV_FIREBASE_STORAGE_BUCKET || ENV_FIREBASE_STORAGE_BUCKET.trim() === "") missingKeys.push("VITE_FIREBASE_STORAGE_BUCKET");
  if (!ENV_FIREBASE_MESSAGING_SENDER_ID || ENV_FIREBASE_MESSAGING_SENDER_ID.trim() === "") missingKeys.push("VITE_FIREBASE_MESSAGING_SENDER_ID");
  if (!ENV_FIREBASE_APP_ID || ENV_FIREBASE_APP_ID.trim() === "") missingKeys.push("VITE_FIREBASE_APP_ID");
  return { valid: missingKeys.length === 0, missingKeys };
}

function getFirebaseConfig() {
  return {
    apiKey: ENV_FIREBASE_API_KEY || "",
    authDomain: ENV_FIREBASE_AUTH_DOMAIN || "",
    projectId: ENV_FIREBASE_PROJECT_ID || "",
    storageBucket: ENV_FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: ENV_FIREBASE_MESSAGING_SENDER_ID || "",
    appId: ENV_FIREBASE_APP_ID || "",
  };
}

const firebaseValidation = validateFirebaseConfig();
export const isFirebaseConfigured = firebaseValidation.valid;

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;

// Initialize eagerly at module level
if (isFirebaseConfigured && typeof window !== "undefined") {
  try {
    if (getApps().length === 0) {
      app = initializeApp(getFirebaseConfig());
    } else {
      app = getApps()[0];
    }

    auth = getAuth(app);

    // Firestore with offline persistence
    try {
      db = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager(undefined),
          cacheSizeBytes: 100 * 1024 * 1024, // 100 MB limit
        }),
        experimentalAutoDetectLongPolling: true,
      });
    } catch {
      try {
        db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
      } catch {
        db = initializeFirestore(app, {});
      }
    }

    // App Check: protege contra abuso da API fora do PWA oficial
    // Produção: definir VITE_RECAPTCHA_SITE_KEY no ambiente
    // Desenvolvimento: não inicializar — App Check exige chave real ou token registrado
    try {
      if (ENV_RECAPTCHA_SITE_KEY && ENV_RECAPTCHA_SITE_KEY.trim() !== "") {
        initializeAppCheck(app, {
          provider: new ReCaptchaEnterpriseProvider(ENV_RECAPTCHA_SITE_KEY),
          isTokenAutoRefreshEnabled: true,
        });
      } else if (import.meta.env.DEV) {
        console.warn(
          "[Firebase] App Check não configurado. Para ativar em dev:\n" +
          "  1. Abra o console do navegador, execute:\n" +
          "     self.FIREBASE_APPCHECK_DEBUG_TOKEN = true\n" +
          "  2. Copie o token gerado e registre em:\n" +
          "     https://console.firebase.google.com/project/_/appcheck/apps\n" +
          "  3. Defina VITE_RECAPTCHA_SITE_KEY no .env.local para produção"
        );
      }
    } catch {
      // App Check não é crítico para operação — falha silenciosa
    }
  } catch (err) {
    console.error("Firebase initialization failed:", err);
  }
}

export { app, db, auth };

export function getDb(): Firestore {
  if (!db) throw new Error("Firestore not initialized. Check Firebase configuration.");
  return db;
}

export function getAuthInstance(): Auth {
  if (!auth) throw new Error("Firebase Auth not initialized. Check Firebase configuration.");
  return auth;
}

export function isFirebaseReady(): boolean {
  return db !== null && auth !== null;
}