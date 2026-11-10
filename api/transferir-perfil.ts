import type { IncomingMessage, ServerResponse } from "node:http";
import type { App } from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { jsonError, readJsonBody } from "./_utils.js";
import { usarFirebaseDaTransferencia } from "./_firebaseDaTransferencia.js";
import { ErroNaTransferencia, lerPedido, processarTransferencia } from "./_transferenciasDePerfil.js";

function usaEmuladoresLocais(): boolean {
  return !process.env.VERCEL && process.env.VITE_USAR_EMULADORES === "true" &&
    process.env.GCLOUD_PROJECT === "demo-vapolist" &&
    process.env.FIREBASE_AUTH_EMULATOR_HOST === "127.0.0.1:9099" &&
    process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:8080";
}

async function autenticar(req: IncomingMessage, aplicativo: App, emuladores: boolean): Promise<DecodedIdToken> {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  const provaDoAplicativo = req.headers["x-firebase-appcheck"];
  if (!token || (!emuladores && typeof provaDoAplicativo !== "string")) {
    throw new ErroNaTransferencia(401, "Abra o VapoList e aguarde a sessão conectar para continuar.");
  }
  try {
    if (!emuladores && typeof provaDoAplicativo === "string") await getAppCheck(aplicativo).verifyToken(provaDoAplicativo);
    return await getAuth(aplicativo).verifyIdToken(token, true);
  } catch {
    throw new ErroNaTransferencia(401, "A sessão não pôde ser confirmada. Reabra o VapoList e tente novamente.");
  }
}

export default async function transferirPerfil(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    jsonError(res, 405, "Envie um pedido de transferência.", "metodo-invalido");
    return;
  }
  try {
    if (!req.headers["content-type"]?.includes("application/json")) throw new ErroNaTransferencia(400, "Pedido de transferência inválido.");
    const corpo: unknown = await readJsonBody(req).catch(() => {
      throw new ErroNaTransferencia(400, "Pedido de transferência inválido.");
    });
    const pedido = lerPedido(corpo);
    const emuladores = usaEmuladoresLocais();
    const resultado = await usarFirebaseDaTransferencia(emuladores, req.headers["x-vercel-oidc-token"], async ({ aplicativo, banco }) => {
      const pessoa = await autenticar(req, aplicativo, emuladores);
      return processarTransferencia({
        banco,
        pessoa: { uid: pessoa.uid, anonima: pessoa.firebase.sign_in_provider === "anonymous" },
        emitirToken: (uid) => getAuth(aplicativo).createCustomToken(uid),
      }, pedido);
    });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(resultado));
  } catch (erro) {
    if (erro instanceof ErroNaTransferencia) {
      jsonError(res, erro.status, erro.message, "transferencia");
    } else {
      console.error("[Transferência de perfil] Falha ao processar o pedido.");
      jsonError(res, 503, "Não foi possível concluir a transferência. Tente novamente.", "transferencia");
    }
  }
}
