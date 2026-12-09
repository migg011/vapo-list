import {
  JANELA_PADRAO_DIAS,
  MIN_OBS_PARA_ESTATISTICA,
} from "@/constantes/analises";
import { obterDataDeHoje } from "@/utilitarios/formatacao/data";
import { normalizarPorUnidade, type UnidadeBaseDePreco } from "./normalizarPorUnidade";

export type UnidadeDeMedida = "g" | "kg" | "ml" | "l" | "un";

export interface VolumeDoProduto {
  valor: number;
  unidade: UnidadeDeMedida;
}

export interface ObservacaoDePreco {
  /** Fingerprint do produto ou chave de apelido. Chaves diferentes não se misturam. */
  produtoChave: string;
  nomeProduto: string;
  categoriaId: string;
  /** Preço unitário em reais, já com 2 casas. */
  valorUnitario: number;
  volume?: VolumeDoProduto;
  /** `AAAA-MM-DD`. */
  data: string;
  cnpj: string;
  storeName: string;
  unidadeNormalizada?: UnidadeBaseDePreco;
}

export type EscopoDePreco = "mesmaLoja" | "todasLojas" | "categoria";

export interface FaixaDePreco {
  min: number;
  max: number;
}

export interface EstatisticaDePreco {
  mediana: number;
  faixa: FaixaDePreco;
  contagem: number;
  dataMaisRecente: string;
  /** Nome da loja da observação mais recente, quando a nota o registrou. */
  nomeDaLojaMaisRecente?: string;
  escopoUsado: EscopoDePreco;
  unidadeNormalizada?: UnidadeBaseDePreco;
}

export interface OpcoesDaEstatistica {
  /** Primeiro escopo tentado. */
  escopo?: EscopoDePreco;
  cnpjAlvo?: string;
  categoriaAlvo?: string;
  /** Produto alvo; sem ele, usa o da primeira observação. */
  produtoChave?: string;
  /** Janela em dias (padrão 90). `0` significa só hoje. */
  janelaDias?: number;
  /** Data de referência `AAAA-MM-DD`; injetada para testes determinísticos. */
  hoje?: string;
  normalizarUnidade?: boolean;
  /** Habilita a cascata de escopo (padrão `true`). */
  fallback?: boolean;
  minObservacoes?: number;
}

const CADEIA_DE_ESCOPOS: Record<EscopoDePreco, EscopoDePreco[]> = {
  mesmaLoja: ["mesmaLoja", "todasLojas", "categoria"],
  todasLojas: ["todasLojas", "categoria"],
  categoria: ["categoria"],
};

function arredondar(valor: number): number {
  return Math.round(valor * 100) / 100;
}

function subtrairDias(dataIso: string, dias: number): string {
  const [ano, mes, dia] = dataIso.split("-").map(Number);
  const referencia = new Date(Date.UTC(ano, mes - 1, dia));
  referencia.setUTCDate(referencia.getUTCDate() - dias);
  return referencia.toISOString().slice(0, 10);
}

function calcularMediana(valores: readonly number[]): number {
  const ordenados = [...valores].sort((primeiro, segundo) => primeiro - segundo);
  const meio = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2 === 1) return arredondar(ordenados[meio]);
  return arredondar((ordenados[meio - 1] + ordenados[meio]) / 2);
}

function filtrarPorEscopo(
  observacoes: readonly ObservacaoDePreco[],
  escopo: EscopoDePreco,
  opcoes: OpcoesDaEstatistica,
): ObservacaoDePreco[] {
  if (escopo === "mesmaLoja") {
    return opcoes.cnpjAlvo
      ? observacoes.filter((observacao) => observacao.cnpj === opcoes.cnpjAlvo)
      : [];
  }
  if (escopo === "categoria") {
    return opcoes.categoriaAlvo
      ? observacoes.filter((observacao) => observacao.categoriaId === opcoes.categoriaAlvo)
      : [];
  }
  return [...observacoes];
}

function montarEstatistica(
  observacoes: readonly ObservacaoDePreco[],
  escopoUsado: EscopoDePreco,
): EstatisticaDePreco {
  const valores = observacoes.map((observacao) => observacao.valorUnitario);
  const datas = observacoes.map((observacao) => observacao.data).sort();
  const unidadeNormalizada = observacoes[0]?.unidadeNormalizada;
  const maisRecente = observacoes.reduce((atual, observacao) =>
    !atual || observacao.data >= atual.data ? observacao : atual, observacoes[0]);
  const nomeDaLojaMaisRecente = maisRecente?.storeName?.trim() ? maisRecente.storeName.trim() : undefined;

  return {
    mediana: calcularMediana(valores),
    faixa: { min: arredondar(Math.min(...valores)), max: arredondar(Math.max(...valores)) },
    contagem: observacoes.length,
    dataMaisRecente: datas[datas.length - 1],
    ...(nomeDaLojaMaisRecente ? { nomeDaLojaMaisRecente } : {}),
    escopoUsado,
    ...(unidadeNormalizada ? { unidadeNormalizada } : {}),
  };
}

/**
 * Estatística pura de preço de UM produto.
 *
 * Sem `opcoes.produtoChave`, assume o produto da primeira observação — as
 * demais chaves são descartadas para nunca misturar produtos diferentes.
 */
export function calcularEstatisticaDePreco(
  observacoes: readonly ObservacaoDePreco[],
  opcoes: OpcoesDaEstatistica = {},
): EstatisticaDePreco | null {
  if (observacoes.length === 0) return null;

  const produtoChave = opcoes.produtoChave ?? observacoes[0].produtoChave;
  const hoje = opcoes.hoje ?? obterDataDeHoje();
  const janelaDias = opcoes.janelaDias ?? JANELA_PADRAO_DIAS;
  const dataLimite = subtrairDias(hoje, janelaDias);

  const doProduto = observacoes.filter(
    (observacao) =>
      observacao.produtoChave === produtoChave && observacao.data >= dataLimite,
  );
  if (doProduto.length === 0) return null;

  const escopoPedido = opcoes.escopo ?? "todasLojas";
  const fallback = opcoes.fallback ?? true;
  const minimo = opcoes.minObservacoes ?? MIN_OBS_PARA_ESTATISTICA;
  const cadeia = CADEIA_DE_ESCOPOS[escopoPedido];

  // O último degrau com observações é o piso: um escopo vazio no fim da
  // cascata (ex.: `categoria` sem `categoriaAlvo`) não apaga o resultado do
  // degrau anterior.
  let ultimaEstatistica: EstatisticaDePreco | null = null;

  for (let indice = 0; indice < cadeia.length; indice++) {
    const escopo = cadeia[indice];
    const filtradas = filtrarPorEscopo(doProduto, escopo, opcoes);
    if (filtradas.length === 0) continue;

    const preparadas = opcoes.normalizarUnidade ? normalizarPorUnidade(filtradas) : filtradas;
    const estatistica = montarEstatistica(preparadas, escopo);
    if (estatistica.contagem >= minimo || !fallback) return estatistica;
    ultimaEstatistica = estatistica;
  }

  return ultimaEstatistica;
}

/** Agrupa observações por produto, sem misturar chaves diferentes. */
export function agruparObservacoesPorProduto(
  observacoes: readonly ObservacaoDePreco[],
): Map<string, ObservacaoDePreco[]> {
  const grupos = new Map<string, ObservacaoDePreco[]>();
  for (const observacao of observacoes) {
    const grupo = grupos.get(observacao.produtoChave);
    if (grupo) grupo.push(observacao);
    else grupos.set(observacao.produtoChave, [observacao]);
  }
  return grupos;
}
