import { initializeApp, getApps, FirebaseApp } from "firebase/app";
import { initializeFirestore, persistentLocalCache, persistentSingleTabManager, connectFirestoreEmulator, Firestore } from "firebase/firestore";
import { getAuth, connectAuthEmulator, Auth } from "firebase/auth";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from "firebase/app-check";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

const ENV_FIREBASE_API_KEY = import.meta.env.VITE_FIREBASE_API_KEY;
const ENV_FIREBASE_AUTH_DOMAIN = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
const ENV_FIREBASE_PROJECT_ID = import.meta.env.VITE_FIREBASE_PROJECT_ID;
const ENV_FIREBASE_STORAGE_BUCKET = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET;
const ENV_FIREBASE_MESSAGING_SENDER_ID = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID;
const ENV_FIREBASE_APP_ID = import.meta.env.VITE_FIREBASE_APP_ID;
const ENV_RECAPTCHA_SITE_KEY = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
const USAR_EMULADORES = import.meta.env.DEV && import.meta.env.VITE_USAR_EMULADORES === "true";
if (USAR_EMULADORES && ENV_FIREBASE_PROJECT_ID !== "demo-vapolist") {
  throw new Error("Os testes locais exigem o projeto demo-vapolist.");
}

function validarConfiguracaoDoFirebase(): { valid: boolean; chavesAusentes: string[] } {
  const chavesAusentes: string[] = [];
  if (!ENV_FIREBASE_API_KEY || ENV_FIREBASE_API_KEY.trim() === "") chavesAusentes.push("VITE_FIREBASE_API_KEY");
  if (!ENV_FIREBASE_AUTH_DOMAIN || ENV_FIREBASE_AUTH_DOMAIN.trim() === "") chavesAusentes.push("VITE_FIREBASE_AUTH_DOMAIN");
  if (!ENV_FIREBASE_PROJECT_ID || ENV_FIREBASE_PROJECT_ID.trim() === "") chavesAusentes.push("VITE_FIREBASE_PROJECT_ID");
  if (!ENV_FIREBASE_STORAGE_BUCKET || ENV_FIREBASE_STORAGE_BUCKET.trim() === "") chavesAusentes.push("VITE_FIREBASE_STORAGE_BUCKET");
  if (!ENV_FIREBASE_MESSAGING_SENDER_ID || ENV_FIREBASE_MESSAGING_SENDER_ID.trim() === "") chavesAusentes.push("VITE_FIREBASE_MESSAGING_SENDER_ID");
  if (!ENV_FIREBASE_APP_ID || ENV_FIREBASE_APP_ID.trim() === "") chavesAusentes.push("VITE_FIREBASE_APP_ID");
  return { valid: chavesAusentes.length === 0, chavesAusentes };
}

function obterConfiguracaoDoFirebase() {
  return {
    apiKey: ENV_FIREBASE_API_KEY || "",
    authDomain: ENV_FIREBASE_AUTH_DOMAIN || "",
    projectId: ENV_FIREBASE_PROJECT_ID || "",
    storageBucket: ENV_FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: ENV_FIREBASE_MESSAGING_SENDER_ID || "",
    appId: ENV_FIREBASE_APP_ID || "",
  };
}

const validacaoDoFirebase = validarConfiguracaoDoFirebase();
export const firebaseEstaConfigurado = validacaoDoFirebase.valid;

let aplicativo: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;
let appCheck: AppCheck | null = null;

// Initialize eagerly at module level
if (firebaseEstaConfigurado && typeof window !== "undefined") {
  try {
    if (getApps().length === 0) {
      aplicativo = initializeApp(obterConfiguracaoDoFirebase());
    } else {
      aplicativo = getApps()[0];
    }

    // App Check: protege contra abuso da API fora do PWA oficial
    // Produção: definir VITE_RECAPTCHA_SITE_KEY no ambiente
    // Desenvolvimento: não inicializar — App Check exige chave real ou token registrado
    try {
      if (!USAR_EMULADORES && ENV_RECAPTCHA_SITE_KEY && ENV_RECAPTCHA_SITE_KEY.trim() !== "") {
        appCheck = initializeAppCheck(aplicativo, {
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
    } catch (erro) {
      registrarDegradacao({
        modulo: "Firebase",
        mensagem: "App Check não inicializou; a API fica sem a proteção contra abuso.",
        causa: erro,
      });
    }

    auth = getAuth(aplicativo);

    // Firestore com persistencia offline
    try {
      db = initializeFirestore(aplicativo, {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager(undefined),
          cacheSizeBytes: 100 * 1024 * 1024, // 100 MB limit
        }),
        experimentalAutoDetectLongPolling: true,
      });
    } catch (erro) {
      // O cache persistente pode falhar (cota, aba única, modo privado): o
      // Firestore segue funcionando, só sem persistência local.
      registrarDegradacao({
        modulo: "Firebase",
        mensagem: "Cache persistente indisponível; o Firestore segue sem persistência local.",
        causa: erro,
      });
      try {
        db = initializeFirestore(aplicativo, { experimentalAutoDetectLongPolling: true });
      } catch (erroDoLongPolling) {
        registrarDegradacao({
          modulo: "Firebase",
          mensagem: "Long polling indisponível; o Firestore segue com a configuração padrão.",
          causa: erroDoLongPolling,
        });
        db = initializeFirestore(aplicativo, {});
      }
    }

    if (USAR_EMULADORES) {
      connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      connectFirestoreEmulator(db, "127.0.0.1", 8080);
    }


  } catch (err) {
    console.error("Falha ao inicializar o Firebase:", err);
  }
}

export { db, auth, appCheck };

export function obterFirestore(): Firestore {
  if (!db) throw new Error("Firestore não inicializado. Verifique a configuração do Firebase.");
  return db;
}

