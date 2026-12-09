import { armazenamento } from "@/utilitarios/armazenamento";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { DadosDaNfce } from "./tipos";

/**
 * Histórico local de QR Codes lidos neste aparelho.
 *
 * Vive no localStorage (não é dado da sala): reescanear a mesma nota ou
 * retomar um QR cuja consulta falhou não deve depender da rede nem de outra
 * pessoa da sala ter lido. É só metadado de leitura — nenhum item é guardado
 * aqui (a nota processada mora em `comprasPreservadas`).
 */
export type OrigemDoRegistroDeQr = "camera" | "galeria" | "manual" | "historico";

export interface RegistroDeQr {
  dados: DadosDaNfce;
  lidoEm: number;
  origem: OrigemDoRegistroDeQr;
}

const CHAVE_DO_HISTORICO = "historico-de-qr-nfce:v1";
export const LIMITE_DO_HISTORICO_DE_QR = 10;

function registroValido(valor: unknown): valor is RegistroDeQr {
  if (!valor || typeof valor !== "object") return false;
  const registro = valor as RegistroDeQr;
  return (
    typeof registro.lidoEm === "number" &&
    typeof registro.dados?.accessKey === "string" &&
    registro.dados.accessKey.length > 0 &&
    typeof registro.dados?.url === "string"
  );
}

export function lerHistoricoDeQr(): RegistroDeQr[] {
  const bruto = armazenamento.get<unknown>(CHAVE_DO_HISTORICO, []);
  if (!Array.isArray(bruto)) return [];
  return bruto.filter(registroValido).slice(0, LIMITE_DO_HISTORICO_DE_QR);
}

/** Registra (ou traz para a frente) um QR lido. Falha de escrita não bloqueia a leitura. */
export function registrarQrNoHistorico(dados: DadosDaNfce, origem: OrigemDoRegistroDeQr): void {
  try {
    const anteriores = lerHistoricoDeQr().filter((registro) => registro.dados.accessKey !== dados.accessKey);
    const atualizado: RegistroDeQr[] = [{ dados, lidoEm: Date.now(), origem }, ...anteriores]
      .slice(0, LIMITE_DO_HISTORICO_DE_QR);
    armazenamento.set(CHAVE_DO_HISTORICO, atualizado);
  } catch (erro) {
    registrarDegradacao({
      modulo: "HistoricoDeQr",
      mensagem: "Não foi possível guardar o QR lido no histórico deste aparelho.",
      causa: erro,
      chave: "guardar-qr",
    });
  }
}

export function removerQrDoHistorico(accessKey: string): RegistroDeQr[] {
  const atualizado = lerHistoricoDeQr().filter((registro) => registro.dados.accessKey !== accessKey);
  armazenamento.set(CHAVE_DO_HISTORICO, atualizado);
  return atualizado;
}

/**
 * Leitura pendente de retomada: o QR recém-lido fica salvo ANTES da consulta
 * à SEFAZ. Se a consulta falhar (timeout, sem rede) ou a página fechar, a
 * leitura é restaurada na próxima abertura em vez de exigir um novo scan do
 * papel. A chave é a mesma das compras preservadas (sala + dono).
 */
interface LeituraPendente {
  dados: DadosDaNfce;
  salvaEm: number;
}

function chaveDaLeituraPendente(chave: string): string {
  return `${chave}leitura-qr-pendente`;
}

export function guardarLeituraPendente(chave: string, dados: DadosDaNfce): void {
  try {
    armazenamento.set(chaveDaLeituraPendente(chave), { dados, salvaEm: Date.now() } satisfies LeituraPendente);
  } catch (erro) {
    registrarDegradacao({
      modulo: "HistoricoDeQr",
      mensagem: "Não foi possível guardar a leitura para retomada.",
      causa: erro,
      chave: "guardar-leitura-pendente",
    });
  }
}

export function lerLeituraPendente(chave: string): DadosDaNfce | null {
  const bruto = armazenamento.get<unknown>(chaveDaLeituraPendente(chave), null);
  if (!bruto || typeof bruto !== "object") return null;
  const dados = (bruto as LeituraPendente).dados;
  return dados && typeof dados.accessKey === "string" && dados.accessKey.length > 0 ? dados : null;
}

export function limparLeituraPendente(chave: string): void {
  armazenamento.remove(chaveDaLeituraPendente(chave));
}
