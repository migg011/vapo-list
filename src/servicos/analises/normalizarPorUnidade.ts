import type { ObservacaoDePreco } from "./estatisticaDePreco";

export type UnidadeBaseDePreco = "kg" | "l";

function familiaDaUnidade(unidade: ObservacaoDePreco["volume"]): UnidadeBaseDePreco | null {
  if (!unidade) return null;
  if (unidade.unidade === "g" || unidade.unidade === "kg") return "kg";
  if (unidade.unidade === "ml" || unidade.unidade === "l") return "l";
  return null;
}

function divisorNaBase(volume: NonNullable<ObservacaoDePreco["volume"]>): number {
  const fator = volume.unidade === "g" || volume.unidade === "ml" ? 1000 : 1;
  return volume.valor / fator;
}

function arredondar(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/**
 * Normaliza o preço por unidade base (kg ou litro).
 *
 * A regra de ouro é conservadora: só normaliza quando TODAS as observações do
 * grupo têm volume conhecido e da MESMA família (massa ou capacidade). Um item
 * avulso sem volume — ou um grupo misto massa/capacidade — volta intacto,
 * porque comparar R$/kg com R$/un produziria um número falso.
 */
export function normalizarPorUnidade(
  observacoes: readonly ObservacaoDePreco[],
): ObservacaoDePreco[] {
  if (observacoes.length === 0) return [];

  const familia = familiaDaUnidade(observacoes[0].volume);
  const todasCompativeis = familia !== null && observacoes.every(
    (observacao) => familiaDaUnidade(observacao.volume) === familia,
  );
  if (!todasCompativeis) {
    return observacoes.map((observacao) => ({ ...observacao, unidadeNormalizada: undefined }));
  }

  const normalizadas: ObservacaoDePreco[] = [];
  for (const observacao of observacoes) {
    const divisor = divisorNaBase(observacao.volume as NonNullable<ObservacaoDePreco["volume"]>);
    if (!Number.isFinite(divisor) || divisor <= 0) {
      return observacoes.map((original) => ({ ...original, unidadeNormalizada: undefined }));
    }
    normalizadas.push({
      ...observacao,
      valorUnitario: arredondar(observacao.valorUnitario / divisor),
      unidadeNormalizada: familia,
    });
  }
  return normalizadas;
}
