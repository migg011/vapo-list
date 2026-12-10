import { db } from "@/biblioteca/firebase";
import { ErroDePersistencia } from "@/servicos/erros/erros";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import {
  caminhoDoRegistroDeQr,
  segmentosDaColecaoDeHistoricoDeQr,
  segmentosDoRegistroDeQr,
} from "@/servicos/persistencia/caminhos";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  setDoc,
} from "@/servicos/persistencia/firestore";
import { dadosDosDocumentos } from "@/servicos/persistencia/leitura";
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

/* ─── Sincronização por sala (Sprint 12) ────────────────────────────────────
 * Espelho no Firestore de `salas/{sala}/historicoDeQr/{chaveDeAcesso}` para
 * qualquer membro da sala ver e retomar QRs lidos em outro dispositivo. É
 * metadado de leitura apenas — a nota processada continua morando nas compras
 * preservadas/histórico. Falha de sincronização degrada em silêncio visível
 * (registro), nunca bloqueia a leitura local. */

export interface ConfiguracaoDaSincronizacaoDeQr {
  idDaSala: string;
  dados: DadosDaNfce;
  origem: OrigemDoRegistroDeQr;
}

export interface ConfiguracaoDaRemocaoDeQr {
  idDaSala: string;
  accessKey: string;
}

interface DocumentoDoRegistroDeQr {
  chaveDeAcesso?: unknown;
  url?: unknown;
  estado?: unknown;
  nomeEstado?: unknown;
  lidoEm?: unknown;
  origem?: unknown;
}

const ORIGENS_DE_QR: readonly OrigemDoRegistroDeQr[] = ["camera", "galeria", "manual", "historico"];

function registroDaSala(dados: DocumentoDoRegistroDeQr): RegistroDeQr | null {
  if (
    typeof dados.chaveDeAcesso !== "string" || dados.chaveDeAcesso.length < 10 ||
    typeof dados.url !== "string" || dados.url.length === 0 ||
    typeof dados.estado !== "string" ||
    typeof dados.nomeEstado !== "string" ||
    typeof dados.lidoEm !== "number" || !Number.isFinite(dados.lidoEm)
  ) {
    return null;
  }
  const origem = ORIGENS_DE_QR.includes(dados.origem as OrigemDoRegistroDeQr)
    ? (dados.origem as OrigemDoRegistroDeQr)
    : "camera";
  return {
    dados: {
      accessKey: dados.chaveDeAcesso,
      url: dados.url,
      state: dados.estado,
      stateName: dados.nomeEstado,
      raw: dados.url,
    },
    lidoEm: dados.lidoEm,
    origem,
  };
}

/** Mescla local + remoto: a leitura mais recente de cada chave vence. */
export function mesclarHistoricoDeQr(
  local: readonly RegistroDeQr[],
  remoto: readonly RegistroDeQr[],
): RegistroDeQr[] {
  const porChave = new Map<string, RegistroDeQr>();
  for (const registro of [...local, ...remoto]) {
    const atual = porChave.get(registro.dados.accessKey);
    if (!atual || registro.lidoEm >= atual.lidoEm) porChave.set(registro.dados.accessKey, registro);
  }
  return [...porChave.values()]
    .sort((primeiro, segundo) => segundo.lidoEm - primeiro.lidoEm)
    .slice(0, LIMITE_DO_HISTORICO_DE_QR);
}

/** Espelha a leitura na sala. Nunca lança: sincronizar é enriquecimento. */
export async function sincronizarQrNaSala({ idDaSala, dados, origem }: ConfiguracaoDaSincronizacaoDeQr): Promise<void> {
  if (!db || !idDaSala || dados.accessKey.length !== 44) return;
  const banco = db;
  const carga = {
    chaveDeAcesso: dados.accessKey,
    url: dados.url,
    estado: dados.state,
    nomeEstado: dados.stateName,
    lidoEm: Date.now(),
    origem,
  };
  try {
    const resultado = await escreverNoFirestore({
      caminho: caminhoDoRegistroDeQr(idDaSala, dados.accessKey),
      operacao: "setDoc",
      dados: carga,
      escritaDireta: () => setDoc(doc(banco, ...segmentosDoRegistroDeQr(idDaSala, dados.accessKey)), carga),
      prioridade: "low",
      chaveDeDeduplicacao: `qr:${idDaSala}:${dados.accessKey}`,
    });
    if (resultado.kind === "error") {
      registrarDegradacao({
        modulo: "HistoricoDeQr",
        mensagem: "Não foi possível sincronizar o QR lido na sala; o histórico local segue valendo.",
        causa: resultado.error,
        chave: "sincronizar-qr",
      });
    }
  } catch (erro) {
    registrarDegradacao({
      modulo: "HistoricoDeQr",
      mensagem: "Não foi possível sincronizar o QR lido na sala; o histórico local segue valendo.",
      causa: erro,
      chave: "sincronizar-qr",
    });
  }
}

/** Apaga o espelho da sala. Nunca lança (mesma razão da sincronização). */
export async function apagarQrDaSala({ idDaSala, accessKey }: ConfiguracaoDaRemocaoDeQr): Promise<void> {
  if (!db || !idDaSala) return;
  const banco = db;
  try {
    const resultado = await escreverNoFirestore({
      caminho: caminhoDoRegistroDeQr(idDaSala, accessKey),
      operacao: "deleteDoc",
      escritaDireta: () => deleteDoc(doc(banco, ...segmentosDoRegistroDeQr(idDaSala, accessKey))),
      prioridade: "low",
      chaveDeDeduplicacao: `qr:${idDaSala}:${accessKey}`,
    });
    if (resultado.kind === "error") {
      registrarDegradacao({
        modulo: "HistoricoDeQr",
        mensagem: "Não foi possível remover o QR da sala; ele pode reaparecer de outro dispositivo.",
        causa: resultado.error,
        chave: "apagar-qr",
      });
    }
  } catch (erro) {
    registrarDegradacao({
      modulo: "HistoricoDeQr",
      mensagem: "Não foi possível remover o QR da sala; ele pode reaparecer de outro dispositivo.",
      causa: erro,
      chave: "apagar-qr",
    });
  }
}

/** Lê o histórico sincronizado da sala. Falha aqui é erro de persistência, não ausência. */
export async function carregarHistoricoDeQrDaSala(idDaSala: string): Promise<RegistroDeQr[]> {
  if (!db) throw new ErroDePersistencia("Não foi possível consultar o histórico de QRs da sala.");
  try {
    const instantaneo = await getDocs(collection(db, ...segmentosDaColecaoDeHistoricoDeQr(idDaSala)));
    return dadosDosDocumentos<DocumentoDoRegistroDeQr>(instantaneo)
      .map(registroDaSala)
      .filter((registro): registro is RegistroDeQr => registro !== null)
      .slice(0, LIMITE_DO_HISTORICO_DE_QR);
  } catch (erro) {
    throw new ErroDePersistencia("Não foi possível consultar o histórico de QRs da sala.", erro);
  }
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
