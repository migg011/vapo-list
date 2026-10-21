/**
 * Normalização de timestamps para milissegundos epoch (number) —
 * a ÚNICA autoridade de conversão de datas do sistema.
 *
 * DECISÃO ARQUITETURAL (ingestão vs. leitura defensiva):
 *
 * O estado interno do React consome APENAS números nativos e imutáveis.
 * A conversão é aplicada nas FRONTEIRAS DE INGESTÃO (itemDoDocumento e
 * patches otimistas), NUNCA em loops de ordenação/comparação — nesses
 * pontos os campos já são números puros e a comparação é aritmética direta.
 *
 * Leituras de DOCUMENTOS do servidor (getDoc / snapshot bruto) têm
 * heterogeneidade INERENTE (Timestamp, Date, POJO {seconds,nanoseconds},
 * ISO string, number, sentinela serverTimestamp) e passam por este módulo
 * uma única vez, com precisão total e sem exceções.
 *
 * Garantias:
 *  - Nunca lança exceção (qualquer entrada é aceita).
 *  - Precisão total: POJO {seconds, nanoseconds} preserva os nanossegundos
 *    (seconds * 1000 + floor(nanoseconds / 1e6)) — sem truncar para o
 *    segundo, o que criaria empates falsos em ordenações.
 *  - Sentinela serverTimestamp (__serverTimestamp__) retorna null: é uma
 *    INSTRUÇÃO de escrita do servidor, não uma data — nunca deve virar 0
 *    (deslocaria a ordenação para a época) nem quebrar.
 */

import { registrarDegradacao } from "./registroDeDegradacao";

export type CarimboDeTempoCompativel =
  | { toMillis: () => number }
  | { getTime: () => number }
  | { seconds: number; nanoseconds?: number }
  | number
  | string
  | null
  | undefined;

const SERVER_TIMESTAMP_MARKER = "__serverTimestamp__";

function finiteOrNull(n: number): number | null {
  return Number.isFinite(n) ? n : null;
}

/**
 * Converte qualquer representação de data para milissegundos epoch.
 * Retorna null quando o valor não é uma data (ausente, sentinela, inválido).
 */
export function paraMillisDeEpoch(val: CarimboDeTempoCompativel): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") return finiteOrNull(val);

  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    // Sentinela de escrita do Firestore — instrução, NÃO uma data.
    if (obj.__type === SERVER_TIMESTAMP_MARKER) return null;
    if (typeof obj.toMillis === "function") {
      try {
        return finiteOrNull((obj as { toMillis: () => number }).toMillis());
      } catch (erro) {
        registrarDegradacao({
          modulo: "Tempo",
          mensagem: "O carimbo de tempo quebrou ao converter para milissegundos.",
          causa: erro,
        });
        return null;
      }
    }
    if (typeof obj.getTime === "function") {
      try {
        return finiteOrNull((obj as { getTime: () => number }).getTime());
      } catch (erro) {
        registrarDegradacao({
          modulo: "Tempo",
          mensagem: "A data quebrou ao converter para milissegundos.",
          causa: erro,
        });
        return null;
      }
    }
    if (typeof obj.seconds === "number") {
      const nanoseconds = typeof obj.nanoseconds === "number" ? obj.nanoseconds : 0;
      return finiteOrNull(obj.seconds * 1000 + Math.floor(nanoseconds / 1e6));
    }
    return null;
  }

  if (typeof val === "string") {
    return finiteOrNull(new Date(val).getTime());
  }

  return null;
}
