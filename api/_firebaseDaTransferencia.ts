import { AsyncLocalStorage } from "node:async_hooks";
import { Firestore } from "@google-cloud/firestore";
import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { GoogleAuth, IdentityPoolClient } from "google-auth-library";
import { ErroNaTransferencia } from "./_transferenciasDePerfil.js";

interface Conexao {
  aplicativo: App;
  banco: Firestore;
}

const NOME_DO_APLICATIVO = "transferencia-vapolist";
const TOKEN_DA_EXECUCAO = new AsyncLocalStorage<string>();
let conexaoDeProducao: Conexao | undefined;

function erroDeConfiguracao(): ErroNaTransferencia {
  return new ErroNaTransferencia(503, "A transferência por código está indisponível neste ambiente.");
}

function obterConexaoDeProducao(): Conexao {
  if (conexaoDeProducao) return conexaoDeProducao;
  const projeto = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const audiencia = process.env.FIREBASE_WIF_AUDIENCE;
  const conta = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT;
  if (!projeto || !audiencia || !conta) throw erroDeConfiguracao();

  const credencialTemporaria = new IdentityPoolClient({
    audience: audiencia,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${conta}:generateAccessToken`,
    subject_token_supplier: {
      async getSubjectToken() {
        // Uma instância aquecida pode atender várias requisições com tokens diferentes.
        const token = TOKEN_DA_EXECUCAO.getStore();
        if (!token) throw erroDeConfiguracao();
        return token;
      },
    },
  });
  const banco = new Firestore({
    projectId: projeto,
    auth: new GoogleAuth({ projectId: projeto, authClient: credencialTemporaria }),
    preferRest: true,
  });
  const aplicativo = initializeApp({
    projectId: projeto,
    serviceAccountId: conta,
    credential: {
      async getAccessToken() {
        const acesso = await credencialTemporaria.getAccessToken();
        const expiraEm = credencialTemporaria.credentials.expiry_date;
        if (!acesso.token || !expiraEm) throw erroDeConfiguracao();
        return { access_token: acesso.token, expires_in: Math.floor((expiraEm - Date.now()) / 1000) };
      },
    },
  }, NOME_DO_APLICATIVO);
  conexaoDeProducao = { aplicativo, banco };
  return conexaoDeProducao;
}

export function usarFirebaseDaTransferencia<Resultado>(
  emuladores: boolean,
  token: string | string[] | undefined,
  executar: (conexao: Conexao) => Promise<Resultado>,
): Promise<Resultado> {
  if (emuladores) {
    const aplicativo = getApps().find((existente) => existente.name === NOME_DO_APLICATIVO)
      ?? initializeApp({ projectId: "demo-vapolist" }, NOME_DO_APLICATIVO);
    return executar({ aplicativo, banco: getFirestore(aplicativo) });
  }
  if (process.env.VERCEL_ENV !== "production" || typeof token !== "string" || !token ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST) {
    throw erroDeConfiguracao();
  }
  return TOKEN_DA_EXECUCAO.run(token, () => executar(obterConexaoDeProducao()));
}
