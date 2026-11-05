import { STATUS_DO_ITEM } from "@/constantes/categorias";
import type { Categoria, RelatorioDeCategoria, Item, EstatisticasDaLista, RegistroDoHistorico, ItemDoHistorico } from "@/tipos";
import { formatarMes } from "@/utilitarios/formatacao/mes";
import type { GrupoDeItensPorCategoria, ItemParaRelatorio } from "./tipos";

export function montarRegistroDoMes(configuracao: {
  chaveDoMes: string;
  itens: Item[];
  categorias: Categoria[];
}): RegistroDoHistorico {
  const { chaveDoMes, itens, categorias } = configuracao;
  const estatisticas = calcularEstatisticasDaLista(itens);
  const relatorios = gerarRelatorioPorCategoria(itens, categorias);
  const categoriaPrincipal = [...relatorios].sort((primeira, segunda) => segunda.spent - primeira.spent)[0];
  const itensCongelados: ItemDoHistorico[] = itens.map((item) => ({
    id: item.id, name: item.name, categoryId: item.categoryId, qty: item.qty, status: item.status,
    ...(item.price !== undefined ? { price: item.price } : {}),
    ...(item.totalPrice !== undefined ? { totalPrice: item.totalPrice } : {}),
  }));
  return {
    id: chaveDoMes,
    monthName: formatarMes(chaveDoMes),
    finalizedAt: Date.now(),
    totalSpent: estatisticas.spent,
    totalProjected: estatisticas.projected,
    itemsCount: estatisticas.total,
    items: itensCongelados,
    categoryTotals: Object.fromEntries(relatorios.map((relatorio) => [relatorio.categoryId, {
      name: relatorio.categoryName, color: relatorio.color, spent: relatorio.spent, projected: relatorio.projected,
    }])),
    ...(categoriaPrincipal && categoriaPrincipal.spent > 0 ? {
      topCategoryId: categoriaPrincipal.categoryId, topCategoryName: categoriaPrincipal.categoryName,
    } : {}),
  };
}

function avisarDivergenciaDeSubtotal(item: ItemParaRelatorio): void {
  if (!import.meta.env.DEV) return;
  if (typeof item.totalPrice !== "number" || typeof item.price !== "number") return;
  if (!Number.isFinite(item.price) || item.price < 0) return;
  if (typeof item.qty !== "number" || !Number.isFinite(item.qty) || item.qty <= 0) return;

  const recalculado = item.price * item.qty;
  if (Math.abs(recalculado - item.totalPrice) > 0.02) {
    console.warn(
      `[FinancialAssertion] Subtotal divergente: totalPrice=${item.totalPrice} vs price*qty=${recalculado}`,
      item,
    );
  }
}

/**
 * Fonte única do subtotal de um item.
 *
 * `totalPrice` é a fonte da verdade monetária (AGENTS §9), desde que seja
 * finito e não negativo. Total negativo é rejeitado pela invariante do
 * domínio (`sanePrecoTotal`), então cai no recálculo por `price × qty`.
 */
export function calcularSubtotalDoItem(item: ItemParaRelatorio): number {
  const preco =
    typeof item.price === "number" && Number.isFinite(item.price) && item.price >= 0
      ? item.price
      : 0;
  const quantidade =
    typeof item.qty === "number" && Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 1;
  const total =
    typeof item.totalPrice === "number" && Number.isFinite(item.totalPrice) && item.totalPrice >= 0
      ? item.totalPrice
      : preco * quantidade;

  if (!Number.isFinite(total)) return 0;

  avisarDivergenciaDeSubtotal(item);

  return total;
}

export function calcularEstatisticasDaLista(items: Item[]): EstatisticasDaLista {
  // Uma única varredura: os 3 `filter` completos a mais rodavam por item a
  // cada mutação da lista (os predicados são os mesmos).
  let pending = 0;
  let bought = 0;
  let skip = 0;

  for (const item of items) {
    if (item.status === STATUS_DO_ITEM.PENDENTE) pending++;
    else if (item.status === STATUS_DO_ITEM.COMPRADO) bought++;
    else if (item.status === STATUS_DO_ITEM.IGNORADO) skip++;
  }
  const total = pending + bought;

  let spent = 0;
  let projected = 0;
  for (const item of items) {
    if (item.status === STATUS_DO_ITEM.IGNORADO) continue;
    const subtotal = calcularSubtotalDoItem(item);
    projected += subtotal;
    if (item.status === STATUS_DO_ITEM.COMPRADO) spent += subtotal;
  }

  if (!Number.isFinite(spent)) spent = 0;
  if (!Number.isFinite(projected)) projected = 0;

  return {
    pending,
    bought,
    skip,
    total,
    progress: total ? bought / total : 0,
    spent,
    projected,
  };
}

const PRIORIDADE_DE_STATUS: Record<string, number> = {
  [STATUS_DO_ITEM.PENDENTE]: 0,
  [STATUS_DO_ITEM.COMPRADO]: 1,
  [STATUS_DO_ITEM.IGNORADO]: 2,
};

function ordenarItens(a: Item, b: Item): number {
  const pa = PRIORIDADE_DE_STATUS[a.status] ?? 0;
  const pb = PRIORIDADE_DE_STATUS[b.status] ?? 0;
  if (pa !== pb) return pa - pb;
  return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
}

export function agruparItensPorCategoria(
  items: Item[],
  categories: Categoria[],
): GrupoDeItensPorCategoria[] {
  const mapa = new Map<string, GrupoDeItensPorCategoria>(
    categories.map((c) => [c.id, { category: c, items: [] as Item[] }]),
  );
  for (const item of items) {
    if (!mapa.has(item.categoryId)) {
      mapa.set(item.categoryId, {
        category: { id: item.categoryId, name: item.categoryId, color: "#8A867C" },
        items: [],
      });
    }
    mapa.get(item.categoryId)!.items.push(item);
  }
  for (const grupo of mapa.values()) {
    grupo.items.sort(ordenarItens);
  }
  return Array.from(mapa.values()).filter((g) => g.items.length > 0);
}

export function gerarRelatorioPorCategoria(
  items: Item[],
  categories: Categoria[],
): RelatorioDeCategoria[] {
  const mapa = new Map<string, RelatorioDeCategoria>();
  const garantir = (categoryId: string): RelatorioDeCategoria => {
    let relatorio = mapa.get(categoryId);
    if (!relatorio) {
      const categoria = categories.find((c) => c.id === categoryId);
      relatorio = {
        categoryId,
        categoryName: categoria?.name ?? categoryId,
        color: categoria?.color ?? "#8A867C",
        itemCount: 0,
        spent: 0,
        projected: 0,
      };
      mapa.set(categoryId, relatorio);
    }
    return relatorio;
  };

  for (const item of items) {
    if (item.status === STATUS_DO_ITEM.IGNORADO) continue;
    const relatorio = garantir(item.categoryId);
    relatorio.itemCount += 1;
    const subtotal = calcularSubtotalDoItem(item);
    relatorio.projected += subtotal;
    if (item.status === STATUS_DO_ITEM.COMPRADO) relatorio.spent += subtotal;
  }

  return Array.from(mapa.values()).sort((a, b) => b.projected - a.projected);
}
