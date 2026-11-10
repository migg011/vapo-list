import { getToken } from "firebase/app-check";
import { signInWithCustomToken, type User } from "firebase/auth";
import { appCheck, auth } from "@/biblioteca/firebase";
import { ErroDeAplicacao, ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";

type PedidoDeTransferencia =
  | { acao: "criar" }
  | { acao: "solicitar" | "cancelar" | "consumir"; codigo: string }
  | { acao: "confirmar"; codigo: string; prova: string };

function exigirSessao(): User {
  if (!navigator.onLine) throw new ErroDePersistencia("Conecte-se à internet para transferir o perfil.");
  if (!auth?.currentUser) throw new ErroDePersistencia("Aguarde a sessão do VapoList conectar.");
  return auth.currentUser;
}

async function solicitar(pedido: PedidoDeTransferencia, pessoa = exigirSessao()): Promise<Record<string, unknown>> {
  try {
    const token = await pessoa.getIdToken();
    const provaDoAplicativo = appCheck ? await getToken(appCheck) : undefined;
    const resposta = await fetch("/api/transferir-perfil", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(provaDoAplicativo ? { "X-Firebase-AppCheck": provaDoAplicativo.token } : {}),
      },
      body: JSON.stringify(pedido),
    });
    const dados: unknown = await resposta.json();
    if (!dados || typeof dados !== "object") throw new ErroDePersistencia("Resposta de transferência inválida.");
    if (!resposta.ok) {
      const mensagem = "error" in dados && typeof dados.error === "string" ? dados.error : "Não foi possível transferir o perfil.";
      throw new ErroDeValidacao(mensagem);
    }
    return dados as Record<string, unknown>;
  } catch (erro) {
    if (erro instanceof ErroDeAplicacao) throw erro;
    throw new ErroDePersistencia("Não foi possível conectar à transferência de perfil. Tente novamente.", erro);
  }
}

export async function gerarCodigoDeTransferencia(): Promise<string> {
  const { codigo } = await solicitar({ acao: "criar" });
  if (typeof codigo !== "string") throw new ErroDePersistencia("O código de transferência não foi recebido.");
  return codigo;
}

export function normalizarCodigoDeTransferencia(valor: string): string {
  return valor.replace(/[\s-]/g, "").toLowerCase();
}

type SolicitacaoDaTransferencia = { tipo: "aprovada" } | { tipo: "aguardando"; prova: string };

export async function solicitarTransferencia(codigo: string): Promise<SolicitacaoDaTransferencia> {
  const { prova, aprovada } = await solicitar({ acao: "solicitar", codigo });
  if (aprovada === true) return { tipo: "aprovada" };
  if (typeof prova !== "string") throw new ErroDePersistencia("O número de confirmação não foi recebido.");
  return { tipo: "aguardando", prova };
}

export async function confirmarTransferencia(codigo: string, prova: string): Promise<void> {
  await solicitar({ acao: "confirmar", codigo, prova });
}

export async function cancelarTransferencia(codigo: string): Promise<void> {
  await solicitar({ acao: "cancelar", codigo });
}

export async function entrarComCodigoDeTransferencia(codigo: string): Promise<{ tipo: "recuperado"; uid: string }> {
  const sessao = auth;
  const pessoa = exigirSessao();
  if (!sessao || !pessoa.isAnonymous) throw new ErroDeValidacao("Este navegador já está conectado a outro perfil.");
  const { token } = await solicitar({ acao: "consumir", codigo }, pessoa);
  if (typeof token !== "string") throw new ErroDePersistencia("A transferência não retornou uma sessão válida.");
  if (sessao.currentUser?.uid !== pessoa.uid) throw new ErroDeValidacao("A sessão mudou durante a transferência.");
  try {
    const resultado = await signInWithCustomToken(sessao, token);
    return { tipo: "recuperado", uid: resultado.user.uid };
  } catch (erro) {
    throw new ErroDePersistencia("Não foi possível abrir o perfil neste navegador. Gere outro código no aparelho antigo.", erro);
  }
}
