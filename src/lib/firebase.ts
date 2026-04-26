import { initializeApp, FirebaseApp } from "firebase/app";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from "firebase/firestore";

/**
 * Valida que todas as variáveis de ambiente Firebase estão presentes.
 * Se alguma estiver faltando, a aplicação não será inicializada.
 */
function validateFirebaseConfig(): boolean {
  // O Vite EXIGE que você escreva o nome completo para funcionar no build final
  const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };

  // Checa se algum valor está faltando
  const missing = Object.entries(config).find(([_, value]) => !value);

  if (missing) {
    console.error(`❌ Firebase config missing: ${missing[0]}`);
    return false;
  }

  return true;
}

/**
 * Constrói a config do Firebase a partir de variáveis de ambiente.
 */
function getFirebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
}

/**
 * Valida a configuração do Firebase no tempo de inicialização.
 */
export const isFirebaseConfigured = validateFirebaseConfig();

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let initializationPromise: Promise<Firestore | null> | null = null;

/**
 * Inicializa o Firebase com persistência offline robusta.
 * Usa persistentLocalCache com multi-tab manager para suportar múltiplas abas.
 *
 * Versão: Firebase v10+ (initializeFirestore com localCache)
 */
async function initializeFirebaseApp(): Promise<Firestore | null> {
  if (dbInstance) {
    return dbInstance;
  }

  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    if (!isFirebaseConfigured) {
      console.error("❌ Firebase configuration is incomplete.");
      return null;
    }

    try {
      const config = getFirebaseConfig();

      if (typeof window === "undefined") {
        // SSR/Node.js context — não inicializar Firestore aqui
        return null;
      }

      app = initializeApp(config);

      // Persistência offline robusta com suporte a múltiplas abas
      const cache = persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      });

      dbInstance = initializeFirestore(app, {
        localCache: cache,
      });

      console.log("✅ Firebase initialized with persistent offline cache");
      return dbInstance;
    } catch (err) {
      console.error("❌ Failed to initialize Firebase:", err);
      return null;
    }
  })();

  return initializationPromise;
}

/**
 * Getter sincronizável para Firestore.
 * Se já inicializado, retorna imediatamente.
 * Se não inicializado, lança erro (deve ser inicializado em App startup).
 */
export function getDb(): Firestore {
  if (!dbInstance) {
    throw new Error(
      "Firestore not initialized. Call initializeFirebaseApp() in your App startup."
    );
  }
  return dbInstance;
}

/**
 * Exporta proxy para 'db' — compatibilidade com código existente.
 * Acesso lazy com verificação de inicialização.
 */
export const db = new Proxy<Firestore>({} as Firestore, {
  get: (target, prop) => {
    if (!dbInstance) {
      throw new Error("Firestore not initialized. Check your Firebase configuration.");
    }
    return (dbInstance as any)[prop];
  },
});

/**
 * Inicializa o Firebase na startup da aplicação.
 * Deve ser chamado em App.tsx antes de usar qualquer hook.
 */
export { initializeFirebaseApp };
