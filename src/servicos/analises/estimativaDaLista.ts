import { STATUS_DO_ITEM } from "@/constantes/categorias";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import type { Item } from "@/tipos";
import { calcularSubtotalDoItem } from "./calculos";
import { chavesTolerantesDoProduto } from "./chaveToleranteDePreco";
import type {
  EscopoDePreco,
  EstatisticaDePreco,
  FaixaDePreco,
} from "./estatisticaDePreco";

export type DegradacaoDaEstimativa = "nenhuma" | "ultimaVez" | "mediana";

/**
 * Estimativa da lista — ESTADO DERIVADO, NUNCA PERSISTIDO.
 *
 * Tudo aqui nasce do histórico e morre na UI; nenhum campo atravessa o ponto
 * único de escrita. A autoridade financeira continua exclusiva do usuário.
 */

export interface EstimativaDoItem {
  itemId: string;
  produtoChave: string;
  nomeProduto: string;
  categoriaId: string;
  qtyPlanejada: number;
  precoMediano?: number;
  faixa?: FaixaDePreco;
  contagem?: number;
  escopoUsado?: EscopoDePreco;
  dataMaisRecente?: string;
  /** Loja da compra mais recente que sustenta a mediana (rótulo de honestidade). */
  nomeDaLoja?: string;
  degradacao: DegradacaoDaEstimativa;
}

export interface EstimativaDaLista {
  totalEstimado: number;
  itensComEstimativa: number;
  itensSemEstimativa: number;
  degradacao: DegradacaoDaEstimativa;
  itens: EstimativaDoItem[];
}

export interface OpcoesDaMontagemDaEstimativa {
  itens: readonly Item[];
  apelidos: MapaDeApelidos;
  estatisticas: ReadonlyMap<string, EstatisticaDePreco>;
}

function arredondar(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export function degradacaoPorContagem(contagem: number): DegradacaoDaEstimativa {
  if (contagem <= 0) return "nenhuma";
  return contagem === 1 ? "ultimaVez" : "mediana";
}

/**
 * Chave de produto usada para buscar preço.
 *
 * As observações do E3 vivem sob o fingerprint do nome FISCAL (o da nota).
 * Quando a casa aprendeu o apelido (o `fingerprintPlanejado` casa com o nome
 * planejado), a busca usa o rótulo fiscal — nome bruto do planejado não acha
 * a nota. Sem apelido, o próprio nome do item é a chave.
 */
export function resolverProdutoChave(nome: string, apelidos: MapaDeApelidos): string {
  const fingerprintDoItem = gerarFingerprintComoTexto(nome);
  for (const apelido of Object.values(apelidos)) {
    if (apelido.fingerprintPlanejado === fingerprintDoItem) {
      return gerarFingerprintComoTexto(apelido.rotuloFiscal);
    }
  }
  return fingerprintDoItem;
}

/**
 * Ordem de busca da base de preço para um item planejado.
 *
 * O degrau exato (apelido aprendido ou fingerprint do próprio nome) é sempre o
 * primeiro; só se ele não tiver base a estimativa desce para as chaves
 * tolerantes (`tipo:`/`produto:`). Assim a correspondência precisa continua
 * mandando, e o fallback garante que o item escrito com outro nome ainda tenha
 * uma referência — nunca o contrário.
 */
export function candidatosDeProdutoChave(nome: string, apelidos: MapaDeApelidos): string[] {
  const candidatos = [resolverProdutoChave(nome, apelidos), gerarFingerprintComoTexto(nome)];
  for (const chave of chavesTolerantesDoProduto(nome)) candidatos.push(chave);
  return [...new Set(candidatos)];
}

function degradacaoGlobal(
  itensComEstimativa: number,
  contagemTotal: number,
): DegradacaoDaEstimativa {
  if (itensComEstimativa === 0) return "nenhuma";
  if (itensComEstimativa === 1 && contagemTotal === 1) return "ultimaVez";
  return "mediana";
}

/**
 * Soma a estimativa dos itens PENDENTES da lista viva.
 *
 * Item já comprado (ou pausado) já tem preço real — estimar de novo inflaria o
 * total. Item sem base não entra (não assume preço zero); só é contado em
 * `itensSemEstimativa`.
 */
export function montarEstimativaDaLista({
  itens,
  apelidos,
  estatisticas,
}: OpcoesDaMontagemDaEstimativa): EstimativaDaLista {
  const estimados: EstimativaDoItem[] = [];
  let itensSemEstimativa = 0;
  let totalEstimado = 0;

  for (const item of itens) {
    if (item.status !== STATUS_DO_ITEM.PENDENTE) continue;

    let produtoChave: string | undefined;
    let estatistica: EstatisticaDePreco | undefined;
    for (const candidata of candidatosDeProdutoChave(item.name, apelidos)) {
      const encontrada = estatisticas.get(candidata);
      if (encontrada && encontrada.contagem > 0) {
        produtoChave = candidata;
        estatistica = encontrada;
        break;
      }
    }
    if (!estatistica || !produtoChave) {
      itensSemEstimativa += 1;
      continue;
    }

    const qtyPlanejada =
      Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 1;
    totalEstimado += qtyPlanejada * estatistica.mediana;
    estimados.push({
      itemId: item.id,
      produtoChave,
      nomeProduto: item.name,
      categoriaId: item.categoryId,
      qtyPlanejada,
      precoMediano: estatistica.mediana,
      faixa: estatistica.faixa,
      contagem: estatistica.contagem,
      escopoUsado: estatistica.escopoUsado,
      dataMaisRecente: estatistica.dataMaisRecente,
      nomeDaLoja: estatistica.nomeDaLojaMaisRecente,
      degradacao: degradacaoPorContagem(estatistica.contagem),
    });
  }

  const contagemTotal = estimados.reduce(
    (total, item) => total + (item.contagem ?? 0),
    0,
  );

  return {
    totalEstimado: arredondar(totalEstimado),
    itensComEstimativa: estimados.length,
    itensSemEstimativa,
    degradacao: degradacaoGlobal(estimados.length, contagemTotal),
    itens: estimados,
  };
}

/**
 * Resumo do projetado exibido na tela: preços reais já digitados + estimativa
 * dos itens pendentes que ainda não têm preço.
 */
export interface ProjetadoComEstimativa {
  projetadoReal: number;
  projetadoEstimado: number;
  projetadoTotal: number;
  itensEstimados: number;
}

export interface OpcoesDoProjetadoComEstimativa {
  itens: readonly Item[];
  estimativa?: EstimativaDaLista;
}

/** Preço que o usuário aceita aplicar de uma vez (botão "aplicar estimativas"). */
export interface AplicacaoDeEstimativa {
  itemId: string;
  precoUnitario: number;
}

/**
 * Itens pendentes SEM preço real que têm estimativa — os únicos que o botão
 * "aplicar estimativas" toca. Item com preço digitado nunca é sobrescrito:
 * aplicar é sempre um gesto do usuário, e o valor aplicado passa a ser preço
 * real dele (editável), que o histórico reaprende na próxima nota/snapshot.
 */
export function selecionarAplicacoesDeEstimativa({
  itens,
  estimativa,
}: OpcoesDoProjetadoComEstimativa): AplicacaoDeEstimativa[] {
  if (!estimativa) return [];
  const porItem = new Map(estimativa.itens.map((estimado) => [estimado.itemId, estimado]));
  const aplicacoes: AplicacaoDeEstimativa[] = [];
  for (const item of itens) {
    if (item.status !== STATUS_DO_ITEM.PENDENTE || itemTemPrecoReal(item)) continue;
    const preco = porItem.get(item.id)?.precoMediano;
    if (preco === undefined || !Number.isFinite(preco) || preco <= 0) continue;
    aplicacoes.push({ itemId: item.id, precoUnitario: preco });
  }
  return aplicacoes;
}

function itemTemPrecoReal(item: Item): boolean {
  const total =
    typeof item.totalPrice === "number" &&
    Number.isFinite(item.totalPrice) &&
    item.totalPrice > 0;
  const preco =
    typeof item.price === "number" &&
    Number.isFinite(item.price) &&
    item.price > 0;
  return total || preco;
}

/**
 * Monta o projetado que a tela mostra.
 *
 * O preço digitado pelo usuário tem prioridade; a estimativa só entra nos itens
 * pendentes sem preço. É estado DERIVADO — o snapshot do mês continua lendo
 * `estatisticas.projected` (somente preços reais), então nenhum valor estimado
 * é persistido.
 */
export function calcularProjetadoComEstimativa({
  itens,
  estimativa,
}: OpcoesDoProjetadoComEstimativa): ProjetadoComEstimativa {
  const estimativasPorItem = new Map(
    (estimativa?.itens ?? []).map((estimado) => [estimado.itemId, estimado]),
  );
  let real = 0;
  let estimado = 0;
  let itensEstimados = 0;

  for (const item of itens) {
    if (item.status === STATUS_DO_ITEM.IGNORADO) continue;

    if (itemTemPrecoReal(item)) {
      real += calcularSubtotalDoItem(item);
      continue;
    }

    if (item.status !== STATUS_DO_ITEM.PENDENTE) continue;

    const referencia = estimativasPorItem.get(item.id);
    const preco = referencia?.precoMediano;
    if (preco === undefined || !Number.isFinite(preco) || preco <= 0) continue;

    const quantidade =
      Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 1;
    estimado += quantidade * preco;
    itensEstimados += 1;
  }

  return {
    projetadoReal: arredondar(real),
    projetadoEstimado: arredondar(estimado),
    projetadoTotal: arredondar(real + estimado),
    itensEstimados,
  };
}
