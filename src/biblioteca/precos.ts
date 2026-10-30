/**
 * Extração de preço do texto livre — fonte ÚNICA.
 *
 * Há dois níveis de leitura: sobre o TEXTO (regex com posição, para segmentar
 * a lista em vários itens) e sobre os TOKENS (já separados, para o parser
 * financeiro). Os dois compartilham a mesma definição de dinheiro — separador
 * decimal com exatamente 2 casas — e é isso que este módulo garante.
 */

export const PADRAO_DE_PRECO = /(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})*|\d+)[.,]\d{2})\b/g;

/** Converte "1.234,56" / "12,90" / "12.90" para o formato numérico do JS. */
export function normalizarMoeda(valor: string): string {
  if (valor.includes(",")) {
    return valor.replace(/\./g, "").replace(",", ".");
  }
  const partes = valor.split(".");
  if (partes.length === 2 && partes[1].length <= 2 && partes[1].length > 0) {
    return valor;
  }
  return valor.replace(/\./g, "");
}

/**
 * Valor de um token isolado, ou `undefined` quando o token não é dinheiro.
 * "500" e "1.234" ficam de fora de propósito: quantidade e código de produto
 * não podem virar preço.
 */
export function valorDoTokenDePreco(token: string): number | undefined {
  const bruto = token.replace(/^[Rr]\$\s*/, "").trim();
  const normalizado = normalizarMoeda(bruto);
  const numero = parseFloat(normalizado);
  if (Number.isNaN(numero) || !normalizado.includes(".")) return undefined;
  const parteDecimal = normalizado.split(".")[1];
  if (!parteDecimal || parteDecimal.length !== 2 || numero < 0) return undefined;
  return numero;
}

export function extrairTodosOsPrecos(tokens: string[]): number[] {
  return tokens
    .map(valorDoTokenDePreco)
    .filter((valor): valor is number => valor !== undefined);
}

export interface PrecoEncontrado {
  valor: number;
  indice: number;
  fim: number;
  bruto: string;
}

/**
 * Preços com posição no texto — é o que permite cortar a lista em itens.
 * O valor aqui serve só de janela de sanidade (0 < valor <= 99.999); o preço
 * final do item continua sendo decidido pelo parser de tokens.
 */
export function encontrarPrecos(texto: string): PrecoEncontrado[] {
  const encontrados: PrecoEncontrado[] = [];
  let correspondencia: RegExpExecArray | null;
  PADRAO_DE_PRECO.lastIndex = 0;
  while ((correspondencia = PADRAO_DE_PRECO.exec(texto)) !== null) {
    const bruto = correspondencia[1];
    const valor = parseFloat(bruto.replace(",", "."));
    if (!Number.isNaN(valor) && valor > 0 && valor <= 99999) {
      encontrados.push({
        valor,
        indice: correspondencia.index,
        fim: correspondencia.index + correspondencia[0].length,
        bruto,
      });
    }
  }
  return encontrados;
}
