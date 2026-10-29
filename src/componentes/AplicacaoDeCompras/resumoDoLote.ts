/**
 * Resumo do lote de importação: contagem por situação com texto em PT-BR.
 * Helper puro de leitura do orquestrador — nada toca Firestore nem regra
 * financeira; a fonte dos valores é a união `SituacaoDeItemNoLote`.
 */

/** Situação de um item submetido à importação em lote. */
export type SituacaoDeItemNoLote = "importado" | "mesclado" | "recusado";

export interface ContagensDoLote {
  importados: number;
  mesclados: number;
  recusados: number;
}

export interface ResumoDoLote {
  texto: string;
  tipo: "sucesso" | "aviso";
}

/** Plural simples: "1 item importado" vs "3 itens importados". */
function parte(quantidade: number, singular: string, plural: string): string {
  return `${quantidade} ${quantidade === 1 ? singular : plural}`;
}

/**
 * Monta o resumo do lote. `null` quando nada aconteceu — não há resumo de
 * vazio: o modal fecha sem toast.
 */
export function montarResumoDoLote(contagem: ContagensDoLote): ResumoDoLote | null {
  const total = contagem.importados + contagem.mesclados + contagem.recusados;
  if (total === 0) return null;

  const partes: string[] = [];
  if (contagem.importados > 0) partes.push(parte(contagem.importados, "item importado", "itens importados"));
  if (contagem.mesclados > 0) partes.push(parte(contagem.mesclados, "item mesclado", "itens mesclados"));
  if (contagem.recusados > 0) partes.push(parte(contagem.recusados, "item recusado", "itens recusados"));

  return {
    texto: partes.join(", "),
    tipo: contagem.recusados > 0 ? "aviso" : "sucesso",
  };
}
