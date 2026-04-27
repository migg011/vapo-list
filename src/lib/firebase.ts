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
function validateFirebaseConfig(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // O Vite EXIGE que você escreva o nome completo para funcionar no build final
  const requiredKeys = [
    "VITE_FIREBASE_API_KEY",
    "VITE_FIREBASE_AUTH_DOMAIN",
    "VITE_FIREBASE_PROJECT_ID",
    "VITE_FIREBASE_STORAGE_BUCKET",
    "VITE_FIREBASE_MESSAGING_SENDER_ID",
    "VITE_FIREBASE_APP_ID",
  ] as const;

  for (const key of requiredKeys) {
    const value = import.meta.env[key];
    if (!value || value.trim() === "") {
      errors.push(key);
    }
  }

  if (errors.length > 0) {
    console.error(
      `❌ Firebase config missing: ${errors.join(", ")}. Check your .env.local file.`
    );
    return { valid: false, errors };
  }

  return { valid: true, errors: [] };
}

/**
 * Constrói a config do Firebase a partir de variáveis de ambiente.
 */
function getFirebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
  };
}

/**
 * Validação da configuração do Firebase (executada na importação).
 */
const firebaseValidation = validateFirebaseConfig();
export const isFirebaseConfigured = firebaseValidation.valid;

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let initializationPromise: Promise<Firestore | null> | null = null;
let initializationFailed = false;

/**
 * Inicializa o Firebase com persistência offline robusta.
 * Usa persistentLocalCache com multi-tab manager para suportar múltiplas abas.
 *
 * Versão: Firebase v10+ (initializeFirestore com localCache)
 * 
 * ⚠️ DEVE ser chamado no App.tsx ANTES de usar qualquer hook!
 */
export async function initializeFirebaseApp(): Promise<Firestore | null> {
  // Se já foi inicializado com sucesso, retorna imediatamente
  if (dbInstance) {
    return dbInstance;
  }

  // Se a inicialização já falhou, não tenta novamente (evita spam de logs)
  if (initializationFailed) {
    console.warn("⚠️ Firebase initialization previously failed. Skipping retry.");
    return null;
  }

  // Se já tem uma promise em andamento, retorna ela (garante inicialização única)
  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    if (!isFirebaseConfigured) {
      console.error(
        "❌ Firebase configuration is incomplete. Missing env vars: " +
          firebaseValidation.errors.join(", ")
      );
      initializationFailed = true;
      return null;
    }

    try {
      // Verificar contexto de execução (SSR/Node.js não pode usar Firestore)
      if (typeof window === "undefined") {
        console.warn("⚠️ Firebase initialization skipped (SSR/Node context detected)");
        initializationFailed = true;
        return null;
      }

      const config = getFirebaseConfig();

      app = initializeApp(config);

      // Persistência offline robusta com suporte a múltiplas abas
      const cache = persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      });

      dbInstance = initializeFirestore(app, {
        localCache: cache,
      });

      console.log("✅ Firebase initialized successfully with persistent offline cache");
      return dbInstance;
    } catch (err) {
      console.error("❌ Failed to initialize Firebase:", err);
      initializationFailed = true;
      return null;
    } finally {
      // Reset a promise para permitir tentativas futuras (opcional)
      // initializationPromise = null;
    }
  })();

  return initializationPromise;
}

/**
 * Getter sincronizável para Firestore.
 * Se não estiver inicializado, lança erro clara.
 * 
 * ⚠️ Use apenas APÓS chamar initializeFirebaseApp()
 */
export function getDb(): Firestore {
  if (!dbInstance) {
    throw new Error(
      "Firestore not initialized. Make sure initializeFirebaseApp() was called in your App startup."
    );
  }
  return dbInstance;
}

/**
 * Verifica se o Firebase está pronto para uso.
 * Use isso em componentes que precisam saber o status.
 */
export function isFirebaseReady(): boolean {
  return dbInstance !== null && isFirebaseConfigured;
}

/**
 * Aguarda até que o Firebase esteja pronto.
 * Use em componentes que dependem do Firestore.
 */
export async function waitForFirebaseReady(maxWaitMs = 10000): Promise<Firestore | null> {
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitMs) {
    if (dbInstance) {
      return dbInstance;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  console.error(`❌ Firebase not ready after ${maxWaitMs}ms`);
  return null;
}

/**
 * Exporta proxy para 'db' — compatibilidade com código existente.
 * Lança erro claro se tentarem usar antes da inicialização.
 */
export const db = new Proxy<Firestore>({} as Firestore, {
  get: (target, prop) => {
    if (!dbInstance) {
      throw new Error(
        "Firestore not initialized. Call initializeFirebaseApp() in App.tsx before rendering components."
      );
    }
    return (dbInstance as any)[prop];
  },
});
