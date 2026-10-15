import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import CategorySection from "@/components/CategorySection/CategorySection";
import type { Item, Category } from "@/types";
import type { ItemRowProps } from "@/components/ItemRow/categoriesEqual";

const { rowRenderCalls } = vi.hoisted(() => ({ rowRenderCalls: [] as string[] }));

vi.mock("@/components/ItemRow/ItemRow", async (importOriginal) => {
  const ReactModule = await import("react");
  const { categoriesEqual } = await import("@/components/ItemRow/categoriesEqual");
  await importOriginal<typeof import("@/components/ItemRow/ItemRow")>();
  const RowSpy = ({ item }: ItemRowProps) => {
    rowRenderCalls.push(item.id);
    return ReactModule.createElement("div", null, item.name);
  };
  return {
    default: ReactModule.memo(RowSpy, categoriesEqual),
  };
});

const CATEGORY: Category = { id: "mercado", name: "Mercado", color: "#f00" };

function makeItem(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    name: `Item ${id}`,
    categoryId: "mercado",
    qty: 1,
    status: "pending",
    createdAt: 1000,
    ...overrides,
  };
}

/* Handlers estáveis no nível do módulo: a comparação de memo usa identidade. */
const ITEM_HANDLERS = {
  onToggleBought: vi.fn(),
  onToggleSkip: vi.fn(),
  onUpdateQty: vi.fn(),
  onRemove: vi.fn(),
  onRequestRemove: vi.fn(),
  onChangeCategory: vi.fn(),
  onUpdatePrice: vi.fn(),
  onUpdateName: vi.fn(),
};

function renderSection(items: Item[], handlers = ITEM_HANDLERS, highlightedId: string | null = null) {
  return render(
    <CategorySection
      category={CATEGORY}
      items={items}
      categories={[CATEGORY]}
      highlightedId={highlightedId}
      handlers={handlers}
    />,
  );
}

beforeEach(() => {
  rowRenderCalls.length = 0;
  vi.clearAllMocks();
});

describe("CategorySection memo", () => {
  it("rerender com as MESMAS referências de item: zero re-renders nas linhas", () => {
    const items = [makeItem("a"), makeItem("b")];

    const view = renderSection(items);
    rowRenderCalls.length = 0;

    view.rerender(
      <CategorySection
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        highlightedId={null}
        handlers={ITEM_HANDLERS}
      />,
    );

    expect(rowRenderCalls).toEqual([]);
  });

  it("mudança pontual de item: só a linha alterada re-renderiza", () => {
    const items = [makeItem("a", { qty: 1 }), makeItem("b")];

    const view = renderSection(items);
    rowRenderCalls.length = 0;

    const changed = [makeItem("a", { qty: 3 }), makeItem("b")];
    view.rerender(
      <CategorySection
        category={CATEGORY}
        items={changed}
        categories={[CATEGORY]}
        highlightedId={null}
        handlers={ITEM_HANDLERS}
      />,
    );

    expect(rowRenderCalls).toEqual(["a"]);
  });

  it("handlers object novo com MESMAS funções: linhas fazem bailout (referências estáveis)", () => {
    const items = [makeItem("a"), makeItem("b")];

    const view = renderSection(items, { ...ITEM_HANDLERS });
    rowRenderCalls.length = 0;

    view.rerender(
      <CategorySection
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        highlightedId={null}
        handlers={{ ...ITEM_HANDLERS }}
      />,
    );

    expect(rowRenderCalls).toEqual([]);
  });

  it("funções de handler realmente novas forçam re-render das linhas", () => {
    const items = [makeItem("a"), makeItem("b")];
    const freshHandlers = () => ({
      onToggleBought: vi.fn(),
      onToggleSkip: vi.fn(),
      onUpdateQty: vi.fn(),
      onRemove: vi.fn(),
      onRequestRemove: vi.fn(),
      onChangeCategory: vi.fn(),
      onUpdatePrice: vi.fn(),
      onUpdateName: vi.fn(),
    });

    const view = renderSection(items, freshHandlers());
    rowRenderCalls.length = 0;

    view.rerender(
      <CategorySection
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        highlightedId={null}
        handlers={freshHandlers()}
      />,
    );

    expect(rowRenderCalls).toEqual(["a", "b"]);
  });

  it("highlightedId mudou: só a linha afetada re-renderiza", () => {
    const items = [makeItem("a"), makeItem("b")];

    const view = renderSection(items, ITEM_HANDLERS, null);
    rowRenderCalls.length = 0;

    view.rerender(
      <CategorySection
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        highlightedId="a"
        handlers={ITEM_HANDLERS}
      />,
    );

    expect(rowRenderCalls).toEqual(["a"]);
  });
});
