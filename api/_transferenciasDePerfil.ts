import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Timestamp, type DocumentReference, type DocumentSnapshot, type Firestore, type Transaction } from "firebase-admin/firestore";

const COLECAO = "transferenciasDePerfil";
const PRAZO_MS = 5 * 60_000;

interface Transferencia {
  chave: string;
  expiraEm: Timestamp;
  destino?: string;
  prova?: string;
  aprovada?: boolean;
}

interface PessoaAutenticada {
  uid: string;
  anonima: boolean;
}

type Pedido =
  | { acao: "criar" }
  | { acao: "solicitar"; codigo: string }
  | { acao: "consumir"; codigo: string }
  | { acao: "cancelar"; codigo: string }
  | { acao: "confirmar"; codigo: string; prova: string };

interface Contexto {
  banco: Firestore;
  pessoa: PessoaAutenticada;
  emitirToken: (uid: string) => Promise<string>;
}

export class ErroNaTransferencia extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

export function lerPedido(valor: unknown): Pedido {
  if (!valor || typeof valor !== "object" || !("acao" in valor)) {
    throw new ErroNaTransferencia(400, "Pedido de transferência inválido.");
  }
  const acao = valor.acao;
  if (acao === "criar") return { acao };
  if (!("codigo" in valor) || typeof valor.codigo !== "string" || !/^[a-f0-9]{24}$/.test(valor.codigo)) {
    throw new ErroNaTransferencia(400, "Confira o código de transferência.");
  }
  const codigo = valor.codigo;
  if (acao === "solicitar" || acao === "consumir" || acao === "cancelar") return { acao, codigo };
  if (acao === "confirmar" && "prova" in valor && typeof valor.prova === "string" && /^\d{6}$/.test(valor.prova)) {
    return { acao, codigo, prova: valor.prova };
  }
  throw new ErroNaTransferencia(400, "Confira o número de confirmação.");
}

function resumir(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}

function exigirTransferencia(instantaneo: DocumentSnapshot, chave: string): Transferencia {
  const registro = instantaneo.data() as Transferencia | undefined;
  if (!registro || registro.chave !== chave || registro.expiraEm.toMillis() <= Date.now()) {
    throw new ErroNaTransferencia(404, "Código inválido, expirado ou já utilizado. Gere outro no aparelho antigo.");
  }
  return registro;
}

async function verificarDestino(transacao: Transaction, contexto: Contexto): Promise<void> {
  const { banco, pessoa } = contexto;
  if (!pessoa.anonima) throw new ErroNaTransferencia(409, "Use um navegador sem outro perfil conectado.");
  const [identidade, salas] = await Promise.all([
    transacao.get(banco.doc(`identidades/${pessoa.uid}`)),
    transacao.get(banco.collection(`perfis/${pessoa.uid}/salas`).limit(1)),
  ]);
  if (identidade.exists || !salas.empty) {
    throw new ErroNaTransferencia(409, "Este navegador já tem um perfil com dados. Abra o VapoList em outro navegador.");
  }
}

async function encontrarOrigem(banco: Firestore, chave: string): Promise<DocumentReference> {
  const consulta = await banco.collection(COLECAO).where("chave", "==", chave).limit(1).get();
  const referencia = consulta.docs[0]?.ref;
  if (!referencia) throw new ErroNaTransferencia(404, "Código inválido, expirado ou já utilizado. Gere outro no aparelho antigo.");
  return referencia;
}

function validarConsumo(registro: Transferencia, uid: string): void {
  if (registro.destino !== uid) throw new ErroNaTransferencia(403, "Este código está vinculado a outro aparelho.");
  if (!registro.aprovada) throw new ErroNaTransferencia(409, "Confirme o número no aparelho antigo antes de concluir.");
}

export async function processarTransferencia(contexto: Contexto, pedido: Pedido): Promise<Record<string, string | number | boolean | undefined>> {
  const { banco, pessoa, emitirToken } = contexto;
  const propria = banco.collection(COLECAO).doc(pessoa.uid);
  if (pedido.acao === "criar") {
    const codigo = randomBytes(12).toString("hex");
    const expiraEm = Date.now() + PRAZO_MS;
    await propria.set({ chave: resumir(codigo), expiraEm: Timestamp.fromMillis(expiraEm) });
    return { codigo, expiraEm };
  }

  const chave = resumir(pedido.codigo);
  if (pedido.acao === "cancelar" || pedido.acao === "confirmar") {
    return banco.runTransaction(async (transacao) => {
      const registro = exigirTransferencia(await transacao.get(propria), chave);
      if (pedido.acao === "cancelar") {
        transacao.delete(propria);
      } else {
        if (!registro.destino || !registro.prova ||
          !timingSafeEqual(Buffer.from(registro.prova, "hex"), Buffer.from(resumir(pedido.prova), "hex"))) {
          throw new ErroNaTransferencia(409, "O número não confere. Use o que aparece no novo aparelho.");
        }
        transacao.update(propria, { aprovada: true });
      }
      return { concluido: true };
    });
  }

  const origem = await encontrarOrigem(banco, chave);
  if (origem.id === pessoa.uid) throw new ErroNaTransferencia(409, "Abra o VapoList no outro aparelho para usar o código.");

  if (pedido.acao === "solicitar") {
    const prova = String(randomInt(0, 1_000_000)).padStart(6, "0");
    return banco.runTransaction(async (transacao) => {
      const registro = exigirTransferencia(await transacao.get(origem), chave);
      if (registro.destino && registro.destino !== pessoa.uid) {
        throw new ErroNaTransferencia(409, "Já existe uma solicitação para este código.");
      }
      await verificarDestino(transacao, contexto);
      if (registro.aprovada) return { aprovada: true };
      transacao.update(origem, { destino: pessoa.uid, prova: resumir(prova), aprovada: false });
      return { prova };
    });
  }

  validarConsumo(exigirTransferencia(await origem.get(), chave), pessoa.uid);
  const token = await emitirToken(origem.id);
  await banco.runTransaction(async (transacao) => {
    const registro = exigirTransferencia(await transacao.get(origem), chave);
    validarConsumo(registro, pessoa.uid);
    await verificarDestino(transacao, contexto);
    transacao.delete(origem);
  });
  return { token };
}
