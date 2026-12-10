import { formatarData } from "@/utilitarios/formatacao/data";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";

/** Escopo de preço exibido no rótulo de honestidade (mesma união do E3). */
export type EscopoDoRotulo = "mesmaLoja" | "todasLojas" | "categoria";

export const TEXTO_DO_ESCOPO_DO_ROTULO: Record<EscopoDoRotulo, string> = {
  mesmaLoja: "nesta loja",
  todasLojas: "em lojas visitadas",
  categoria: "na categoria",
};

export const TEXTO_SEM_BASE_DE_PRECOS = "Sem base de preços para este item";

export interface DadosDoRotuloHonestidade {
  contagem: number;
  escopoUsado: EscopoDoRotulo;
  /** `AAAA-MM-DD`; ignorado quando não há contagem. */
  dataMaisRecente: string;
  /** Loja da compra mais recente; anexado ao texto quando presente. */
  nomeDaLoja?: string;
  /** Menor preço da base, quando conhecido. */
  faixaMinima?: number;
  /** Maior preço da base, quando conhecido. */
  faixaMaxima?: number;
}

/**
 * A faixa só entra no texto quando a amplitude é relevante (>= 25% sobre o
 * mínimo): com preços quase iguais ela só polui o rótulo; com variação
 * grande, é o sinal de que a mediana pode errar para mais ou para menos.
 */
function montarTextoDaFaixa(faixaMinima?: number, faixaMaxima?: number): string {
  if (
    faixaMinima === undefined || faixaMaxima === undefined ||
    !Number.isFinite(faixaMinima) || !Number.isFinite(faixaMaxima) ||
    faixaMinima <= 0 || faixaMaxima <= faixaMinima ||
    faixaMaxima < faixaMinima * 1.25
  ) {
    return "";
  }
  return ` · faixa ${formatarMoeda(faixaMinima)}–${formatarMoeda(faixaMaxima)}`;
}

/**
 * Textos exatos do rótulo de honestidade (US-20).
 *
 * Ficam fora do componente para qualquer extração de i18n futura encontrar as
 * três formas num lugar só — e para o teste comparar string, não JSX.
 */
export function montarTextoDoRotuloHonestidade({
  contagem,
  escopoUsado,
  dataMaisRecente,
  nomeDaLoja,
  faixaMinima,
  faixaMaxima,
}: DadosDoRotuloHonestidade): string {
  if (contagem <= 0) return TEXTO_SEM_BASE_DE_PRECOS;

  const escopo = TEXTO_DO_ESCOPO_DO_ROTULO[escopoUsado];
  const data = formatarData(dataMaisRecente);
  const loja = nomeDaLoja?.trim() ? ` · ${nomeDaLoja.trim()}` : "";
  const faixa = montarTextoDaFaixa(faixaMinima, faixaMaxima);

  if (contagem === 1) {
    return `Baseado em 1 compra ${escopo} em ${data}${loja}`;
  }
  return `Mediana de ${contagem} compras ${escopo} (última em ${data})${loja}${faixa}`;
}
