import { STATUS_DO_ITEM } from "@/constants/categories";
import type { Category, CategoryReport, Item, ShoppingStats } from "@/types";
import type { GrupoDeItensPorCategoria, ItemParaRelatorio } from "./tipos";

/**
 * Fonte única do subtotal de um item.
 *
 * Regras (as mesmas em toda a aplicação — tela, relatório por categoria e PDF):
 * - `totalPrice` é a fonte da verdade monetária (AGENTS §9), desde que seja
 *   um número finito e não negativo;
 * - sem `totalPrice` válido, o subtotal é `price × qty`, com `price` válido
 *   (finito e ≥ 0) e `qty` válida (finita e ≥ 1);
 * - `totalPrice` negativo é rejeitado pela invariante financeira do domínio
 *   (`sanePrecoTotal`), então cai no recálculo por `price × qty`.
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

  if (
    import.meta.env.DEV &&
    typeof item.totalPrice === "number" &&
    typeof item.price === "number" &&
    Number.isFinite(item.price) &&
    item.price >= 0 &&
    typeof item.qty === "number" &&
    Number.isFinite(item.qty) &&
    item.qty > 0
  ) {
    const recalculado = item.price * item.qty;
    if (Math.abs(recalculado - item.totalPrice) > 0.02) {
      console.warn(
        `[FinancialAssertion] Subtotal divergente: totalPrice=${item.totalPrice} vs price*qty=${recalculado}`,
        item,
      );
    }
  }

  return total;
}

/** Agrega os contadores e os totais da lista ativa. */
export function calcularEstatisticasDaLista(items: Item[]): ShoppingStats {
  const pending = items.filter((i) => i.status === STATUS_DO_ITEM.PENDENTE).length;
  const bought = items.filter((i) => i.status === STATUS_DO_ITEM.COMPRADO).length;
  const skip = items.filter((i) => i.status === STATUS_DO_ITEM.IGNORADO).length;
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

/** Agrupa os itens por categoria, na ordem das categorias e com ordenação interna. */
export function agruparItensPorCategoria(
  items: Item[],
  categories: Category[],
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

/** Gera o relatório agregado por categoria, do maior projetado para o menor. */
export function gerarRelatorioPorCategoria(
  items: Item[],
  categories: Category[],
): CategoryReport[] {
  const mapa = new Map<string, CategoryReport>();
  const garantir = (categoryId: string): CategoryReport => {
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
