import { initializeApp, FirebaseApp } from "firebase/app";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
  CACHE_SIZE_UNLIMITED,
} from "firebase/firestore";

/**
 * CRÍTICO: Todas as variáveis de ambiente são lidas ESTATICAMENTE aqui.
 * O Vite PRECISA ver o nome completo (import.meta.env.VITE_FIREBASE_*) durante a compilação.
 * Não use loops, Object.entries ou acesso dinâmico como import.meta.env[key].
 */
const ENV_FIREBASE_API_KEY = import.meta.env.VITE_FIREBASE_API_KEY;
const ENV_FIREBASE_AUTH_DOMAIN = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
const ENV_FIREBASE_PROJECT_ID = import.meta.env.VITE_FIREBASE_PROJECT_ID;
const ENV_FIREBASE_STORAGE_BUCKET = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET;
const ENV_FIREBASE_MESSAGING_SENDER_ID = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID;
const ENV_FIREBASE_APP_ID = import.meta.env.VITE_FIREBASE_APP_ID;

/**
 * Valida que todas as variáveis de ambiente Firebase estão presentes e não estão vazias.
 * Retorna a lista EXATA de chaves que faltam, para debug na Vercel.
 */
function validateFirebaseConfig(): { valid: boolean; missingKeys: string[] } {
  const missingKeys: string[] = [];

  // Validar cada chave INDIVIDUALMENTE (sem loops)
  if (!ENV_FIREBASE_API_KEY || ENV_FIREBASE_API_KEY.trim() === "") {
    missingKeys.push("VITE_FIREBASE_API_KEY");
  }

  if (!ENV_FIREBASE_AUTH_DOMAIN || ENV_FIREBASE_AUTH_DOMAIN.trim() === "") {
    missingKeys.push("VITE_FIREBASE_AUTH_DOMAIN");
  }

  if (!ENV_FIREBASE_PROJECT_ID || ENV_FIREBASE_PROJECT_ID.trim() === "") {
    missingKeys.push("VITE_FIREBASE_PROJECT_ID");
  }

  if (!ENV_FIREBASE_STORAGE_BUCKET || ENV_FIREBASE_STORAGE_BUCKET.trim() === "") {
    missingKeys.push("VITE_FIREBASE_STORAGE_BUCKET");
  }

  if (!ENV_FIREBASE_MESSAGING_SENDER_ID || ENV_FIREBASE_MESSAGING_SENDER_ID.trim() === "") {
    missingKeys.push("VITE_FIREBASE_MESSAGING_SENDER_ID");
  }

  if (!ENV_FIREBASE_APP_ID || ENV_FIREBASE_APP_ID.trim() === "") {
    missingKeys.push("VITE_FIREBASE_APP_ID");
  }

  if (missingKeys.length > 0) {
    console.error(
      `❌ Firebase configuration incomplete. Missing or empty environment variables:\n` +
      `   ${missingKeys.map((k) => `- ${k}`).join("\n   ")}\n` +
      `   Please set these in your .env.local (local) or Vercel project settings (production).`
    );
    return { valid: false, missingKeys };
  }

  return { valid: true, missingKeys: [] };
}

/**
 * Constrói a configuração do Firebase a partir das variáveis de ambiente já lidas.
 * Garante que cada campo terá um valor (nunca undefined).
 */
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

/**
 * Valida a configuração no momento da importação do módulo.
 * Executa uma única vez quando firebase.ts é carregado.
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
 * ⚠️ Não chame isso múltiplas vezes — apenas uma vez na startup.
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
    // Verificar validação feita na importação
    if (!isFirebaseConfigured) {
      console.error(
        `❌ Firebase cannot initialize: missing or invalid environment variables:\n` +
        `   ${firebaseValidation.missingKeys.map((k) => `- ${k}`).join("\n   ")}\n` +
        `   Environment variables read:\n` +
        `   - VITE_FIREBASE_API_KEY: ${ENV_FIREBASE_API_KEY ? "✓" : "✗ (missing/empty)"}\n` +
        `   - VITE_FIREBASE_AUTH_DOMAIN: ${ENV_FIREBASE_AUTH_DOMAIN ? "✓" : "✗ (missing/empty)"}\n` +
        `   - VITE_FIREBASE_PROJECT_ID: ${ENV_FIREBASE_PROJECT_ID ? "✓" : "✗ (missing/empty)"}\n` +
        `   - VITE_FIREBASE_STORAGE_BUCKET: ${ENV_FIREBASE_STORAGE_BUCKET ? "✓" : "✗ (missing/empty)"}\n` +
        `   - VITE_FIREBASE_MESSAGING_SENDER_ID: ${ENV_FIREBASE_MESSAGING_SENDER_ID ? "✓" : "✗ (missing/empty)"}\n` +
        `   - VITE_FIREBASE_APP_ID: ${ENV_FIREBASE_APP_ID ? "✓" : "✗ (missing/empty)"}`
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

      // Persistência offline robusta com suporte a múltiplas abas e cache ilimitado
      const cache = persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
        cacheSizeBytes: CACHE_SIZE_UNLIMITED,
      });

      dbInstance = initializeFirestore(app, {
        localCache: cache,
      });

      console.log("✅ Firebase initialized with offline persistence (multi-tab, unlimited cache)");
      return dbInstance;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      
      // Fallback: se persistente falhar, tentar modo não-persistente
      if (errorMessage.includes("IndexedDB") || errorMessage.includes("persistence")) {
        try {
          console.warn("⚠️ Offline cache failed, falling back to in-memory mode:", errorMessage);
          app = initializeApp(config);
          dbInstance = initializeFirestore(app, { 
            experimentalForceLongPolling: true,
          });
          console.log("✅ Firebase initialized in-memory (fallback mode)");
          return dbInstance;
        } catch (fallbackErr) {
          console.error("❌ Firebase fallback also failed:", fallbackErr);
          initializationFailed = true;
          return null;
        }
      }
      
      console.error("❌ Failed to initialize Firebase:", err);
      initializationFailed = true;
      return null;
    }
  })();

  return initializationPromise;
}

/**
 * Getter sincronizável para Firestore.
 * Se não estiver inicializado, lança erro claro.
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
 * 
 * @param maxWaitMs Tempo máximo de espera em milissegundos (default: 10000)
 * @returns Promise<Firestore | null> - instância do Firestore ou null se timeout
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
  get: (target, prop: PropertyKey) => {
    if (!dbInstance) {
      throw new Error(
        "Firestore not initialized. Call initializeFirebaseApp() in App.tsx before rendering components."
      );
    }
    // Since we're proxying a Firestore instance, we can safely access its properties
    return (dbInstance as Firestore)[prop];
  },
});
