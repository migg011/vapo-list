import { doc, updateDoc } from "@/servicos/persistencia/firestore";
import { obterFirestore } from "@/biblioteca/firebase";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import type { Item, PayloadDeEscrita } from "@/tipos";
import type { EntradaDoDicionarioSemantico } from "./tipos";
import { caminhoDoItem, segmentosDoItem } from "@/servicos/persistencia/caminhos";
import {
  criarContextoSemantico,
  aplicarEnriquecimentoSemanticoSeguro,
  CAMPOS_SEMANTICOS_PERMITIDOS,
} from "@/servicos/financeiro/guardaSemantica";
import type { DadosDeEnriquecimento, ContextoSemantico } from "@/servicos/financeiro/guardaSemantica";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

export interface ResultadoDaGravacaoDeRetorno {
  applied: boolean;
  reason?: string;
}

export async function enriquecerItemDoDicionario(
  item: Item,
  entrada: EntradaDoDicionarioSemantico,
  listId: string,
): Promise<ResultadoDaGravacaoDeRetorno> {
  // O contexto é montado a partir do item ATUAL. A trava de época existia para
  // descartar previsões tardias da IA; sem agendador, não há época capturada.
  const context: ContextoSemantico = criarContextoSemantico(item);

  const enrichment: DadosDeEnriquecimento = {
    canonicalFingerprint: entrada.canonicalFingerprint,
    canonicalName: entrada.canonicalName,
    displayName: entrada.displayName,
    categoryId: entrada.categoryId,
    categoryLabel: entrada.categoryLabel,
    confidence: entrada.confidence.score,
    source: entrada.source,
    reviewed: entrada.reviewed,
    normalizerVersion: entrada.normalizerVersion,
  };

  const result = aplicarEnriquecimentoSemanticoSeguro(item, enrichment as unknown as Parameters<typeof aplicarEnriquecimentoSemanticoSeguro>[1], context);
  if (!result.aplicado || !result.item) {
    return { applied: false, reason: result.motivo };
  }

  const enriched = result.item;
  const payloadDeEscrita: PayloadDeEscrita = {};
  for (const chave of CAMPOS_SEMANTICOS_PERMITIDOS) {
    const newVal = (enriched as unknown as Record<string, unknown>)[chave];
    const oldVal = (item as unknown as Record<string, unknown>)[chave];
    if (newVal !== oldVal) {
      (payloadDeEscrita as Record<string, unknown>)[chave] = newVal;
    }
  }

  if (Object.keys(payloadDeEscrita).length === 0) {
    return { applied: false, reason: "sem_alteracoes" };
  }

  payloadDeEscrita.semanticVersion = (enriched.semanticVersion ?? 0) + 1;

  try {
    const wResult = await escreverNoFirestore({
      caminho: caminhoDoItem(listId, item.id),
      operacao: "updateDoc",
      dados: payloadDeEscrita,
      escritaDireta: () => updateDoc(doc(obterFirestore(), ...segmentosDoItem(listId, item.id)), payloadDeEscrita as Record<string, unknown> & Parameters<typeof updateDoc>[1]),
      ...{ prioridade: "low", chaveDeDeduplicacao: `enrich:${item.id}` },
    });
    return { applied: wResult.kind !== "error" };
  } catch (err) {
    // A escrita é de enriquecimento (prioridade baixa): o item continua
    // válido sem ele, mas a causa da falha não pode se perder.
    registrarDegradacao({
      modulo: "GravacaoDeRetorno",
      mensagem: `Não foi possível gravar o enriquecimento do item "${item.name}".`,
      causa: err,
      chave: "gravacao-de-retorno",
    });
    return { applied: false, reason: String(err) };
  }
}
