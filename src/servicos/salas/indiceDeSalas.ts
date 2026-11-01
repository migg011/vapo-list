import { ErroDeValidacao } from "@/servicos/erros/erros";
import { ehCodigoDeSalaValido, validarCodigoDeSala } from "./codigoDaSala";

/** Limite do rótulo privado — casa com a validação das rules do perfil. */
export const LIMITE_DO_ROTULO_DE_SALA = 40;

export type PapelNaSala = "dono" | "participante";

/**
 * Uma sala no índice PRIVADO do usuário (perfil no Firestore + cache local).
 * O rótulo é metainformação local: nunca é gravado no documento da sala, que
 * é compartilhado com os participantes.
 */
export interface SalaDoIndice {
  idDaSala: string;
  rotulo: string;
  papel: PapelNaSala;
  criadaEm: number;
  atualizadaEm: number;
}

export function normalizarRotuloDeSala(rotulo: string): string {
  return rotulo.replace(/\s+/g, " ").trim();
}

/** Lança quando o rótulo não pode ser exibido com segurança. */
export function validarRotuloDeSala(rotulo: string): string {
  const normalizado = normalizarRotuloDeSala(rotulo);
  if (!normalizado) {
    throw new ErroDeValidacao("O rótulo da sala não pode ficar vazio.");
  }
  if (normalizado.length > LIMITE_DO_ROTULO_DE_SALA) {
    throw new ErroDeValidacao(
      `O rótulo da sala deve ter no máximo ${LIMITE_DO_ROTULO_DE_SALA} caracteres.`,
    );
  }
  if (/[<>]/.test(normalizado)) {
    throw new ErroDeValidacao("O rótulo da sala não pode conter < ou >.");
  }
  return normalizado;
}

/** Sem rótulo informado, o próprio código identifica a sala no seletor. */
export function rotuloPadraoDaSala(idDaSala: string): string {
  return idDaSala;
}

function numeroFinito(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

/** Rótulo persistido válido ou o código da sala (nunca lança na leitura). */
function rotuloDoDocumento(valor: unknown, idDaSala: string): string {
  if (typeof valor !== "string") return idDaSala;
  const normalizado = normalizarRotuloDeSala(valor);
  const valido =
    normalizado.length > 0 &&
    normalizado.length <= LIMITE_DO_ROTULO_DE_SALA &&
    !/[<>]/.test(normalizado);
  return valido ? normalizado : idDaSala;
}

/**
 * Documento do índice -> entrada do domínio. Dado corrompido ou adulterado
 * (id fora do contrato, rótulo inválido, data não numérica) não derruba a
 * leitura: o que não dá para aproveitar cai no padrão.
 *
 * `agora` só é usado quando a data de criação não existe — a entrada nunca
 * nasce sem uma referência temporal para o merge LWW.
 */
export function salaDoIndiceDoDocumento(
  idDaSala: string,
  dados: Record<string, unknown>,
  agora: number,
): SalaDoIndice | null {
  if (!ehCodigoDeSalaValido(idDaSala)) return null;
  const criadaEm = numeroFinito(dados.criadaEm) ?? agora;
  return {
    idDaSala,
    rotulo: rotuloDoDocumento(dados.rotulo, idDaSala),
    papel: dados.papel === "dono" ? "dono" : "participante",
    criadaEm,
    atualizadaEm: numeroFinito(dados.atualizadaEm) ?? criadaEm,
  };
}

/**
 * Normaliza o índice lido do armazenamento local (que não tem garantia de
 * forma): entradas inválidas são descartadas e ids repetidos ficam com a
 * primeira ocorrência.
 */
export function normalizarIndiceDoArmazenamento(
  bruto: unknown,
  agora: number,
): SalaDoIndice[] {
  if (!Array.isArray(bruto)) return [];
  const porId = new Map<string, SalaDoIndice>();
  for (const entrada of bruto) {
    if (!entrada || typeof entrada !== "object") continue;
    const registro = entrada as Record<string, unknown>;
    if (typeof registro.idDaSala !== "string") continue;
    const sala = salaDoIndiceDoDocumento(registro.idDaSala, registro, agora);
    if (sala && !porId.has(sala.idDaSala)) porId.set(sala.idDaSala, sala);
  }
  return ordenarSalas([...porId.values()]);
}

export interface EntradaDoIndice {
  idDaSala: string;
  rotulo?: string;
  /** Ausente = mantém o papel atual (ou "participante" na criação). */
  papel?: PapelNaSala;
  agora: number;
}

export function ordenarSalas(salas: SalaDoIndice[]): SalaDoIndice[] {
  return [...salas].sort((a, b) => {
    const porRotulo = a.rotulo.localeCompare(b.rotulo, "pt-BR", {
      sensitivity: "base",
    });
    return porRotulo !== 0 ? porRotulo : a.idDaSala.localeCompare(b.idDaSala);
  });
}

/**
 * Insere ou atualiza uma sala. Um registro existente mantém o rótulo e a data
 * de criação; o papel e a data de atualização são renovados (o papel é
 * derivado da sala e pode mudar quando a verificação de acesso roda).
 */
export function registrarSala(
  salas: SalaDoIndice[],
  entrada: EntradaDoIndice,
): SalaDoIndice[] {
  const idDaSala = validarCodigoDeSala(entrada.idDaSala);
  const existente = salas.find((sala) => sala.idDaSala === idDaSala);

  if (!existente) {
    return ordenarSalas([
      ...salas,
      {
        idDaSala,
        rotulo:
          entrada.rotulo === undefined
            ? rotuloPadraoDaSala(idDaSala)
            : validarRotuloDeSala(entrada.rotulo),
        papel: entrada.papel ?? "participante",
        criadaEm: entrada.agora,
        atualizadaEm: entrada.agora,
      },
    ]);
  }

  const rotulo =
    entrada.rotulo === undefined
      ? existente.rotulo
      : validarRotuloDeSala(entrada.rotulo);
  const papel = entrada.papel ?? existente.papel;

  if (rotulo === existente.rotulo && papel === existente.papel) {
    // Mesmo conteúdo: devolver a mesma referência evita re-render e
    // re-gravação desnecessária.
    return salas;
  }

  const atualizada: SalaDoIndice = {
    ...existente,
    rotulo,
    papel,
    // A versão só avança — nunca retrocede, mesmo com relógio atrasado.
    atualizadaEm: Math.max(entrada.agora, existente.atualizadaEm),
  };
  return ordenarSalas(
    salas.map((sala) => (sala.idDaSala === idDaSala ? atualizada : sala)),
  );
}

export interface RenomeacaoDeSala {
  idDaSala: string;
  rotulo: string;
  agora: number;
}

export function renomearSala(
  salas: SalaDoIndice[],
  renomeacao: RenomeacaoDeSala,
): SalaDoIndice[] {
  const alvo = salas.find((sala) => sala.idDaSala === renomeacao.idDaSala);
  if (!alvo) {
    throw new ErroDeValidacao(
      "A sala não está no índice; não há rótulo a renomear.",
    );
  }
  const rotulo = validarRotuloDeSala(renomeacao.rotulo);
  if (rotulo === alvo.rotulo) {
    return salas;
  }
  return ordenarSalas(
    salas.map((sala) =>
      sala.idDaSala === renomeacao.idDaSala
        ? {
            ...sala,
            rotulo,
            atualizadaEm: Math.max(renomeacao.agora, sala.atualizadaEm),
          }
        : sala,
    ),
  );
}

export function esquecerSala(
  salas: SalaDoIndice[],
  idDaSala: string,
): SalaDoIndice[] {
  const restantes = salas.filter((sala) => sala.idDaSala !== idDaSala);
  return restantes.length === salas.length ? (salas) : restantes;
}

/**
 * União dos índices local e remoto por `idDaSala`, com a versão mais nova
 * vencendo. No empate o LOCAL vence: ele pode ser um renomeio feito offline
 * que ainda não chegou ao servidor.
 */
export function mesclarIndices(
  locais: SalaDoIndice[],
  remotas: SalaDoIndice[],
): SalaDoIndice[] {
  const porId = new Map<string, SalaDoIndice>();
  for (const sala of locais) porId.set(sala.idDaSala, sala);
  for (const remota of remotas) {
    const local = porId.get(remota.idDaSala);
    if (!local || remota.atualizadaEm > local.atualizadaEm) {
      porId.set(remota.idDaSala, remota);
    }
  }
  return ordenarSalas([...porId.values()]);
}
