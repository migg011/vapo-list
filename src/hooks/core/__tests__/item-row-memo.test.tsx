import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import ItemRow from "@/components/ItemRow/ItemRow";
import { categoriesEqual, type ItemRowProps } from "@/components/ItemRow/categoriesEqual";
import type { Item, Category } from "@/types";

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
const HANDLERS = {
  onToggleBought: vi.fn(),
  onToggleSkip: vi.fn(),
  onUpdateQty: vi.fn(),
  onRemove: vi.fn(),
  onChangeCategory: vi.fn(),
  onUpdatePrice: vi.fn(),
  onUpdateName: vi.fn(),
};

function props(item: Item, overrides: Partial<ItemRowProps> = {}): ItemRowProps {
  return {
    item,
    categories: [CATEGORY],
    highlighted: false,
    ...HANDLERS,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ItemRow memo comparator (categoriesEqual)", () => {
  it("mesmas referências: igual (bailout)", () => {
    const item = makeItem("a");
    expect(categoriesEqual(props(item), props(item))).toBe(true);
  });

  it("mudança só de metadados (semanticVersion): igual (bailout)", () => {
    expect(
      categoriesEqual(
        props(makeItem("a", { semanticVersion: 1 })),
        props(makeItem("a", { semanticVersion: 2 })),
      ),
    ).toBe(true);
  });

  it("mudança só de metadados (canonicalName): igual (bailout)", () => {
    expect(
      categoriesEqual(
        props(makeItem("a", { canonicalName: "Arroz" })),
        props(makeItem("a", { canonicalName: "Arroz Tipo 1" })),
      ),
    ).toBe(true);
  });

  it("totalPrice mudou: diferente (re-render)", () => {
    expect(
      categoriesEqual(
        props(makeItem("a", { price: 5, qty: 1, totalPrice: 5 })),
        props(makeItem("a", { price: 5, qty: 1, totalPrice: 8 })),
      ),
    ).toBe(false);
  });

  it("qty mudou: diferente (re-render)", () => {
    expect(
      categoriesEqual(
        props(makeItem("a", { qty: 1 })),
        props(makeItem("a", { qty: 2 })),
      ),
    ).toBe(false);
  });

  it("price mudou: diferente (re-render)", () => {
    expect(
      categoriesEqual(
        props(makeItem("a", { price: 5 })),
        props(makeItem("a", { price: 6 })),
      ),
    ).toBe(false);
  });

  it("status mudou: diferente (re-render)", () => {
    expect(
      categoriesEqual(
        props(makeItem("a", { status: "pending" })),
        props(makeItem("a", { status: "bought" })),
      ),
    ).toBe(false);
  });

  it("categorias mudaram: diferente (re-render)", () => {
    const p1 = props(makeItem("a"));
    const p2 = props(makeItem("a"));
    p2.categories = [{ id: "outros", name: "Outros", color: "#0f0" }];
    expect(categoriesEqual(p1, p2)).toBe(false);
  });

  it("handler object novo (não memoizado): diferente (re-render)", () => {
    const p1 = props(makeItem("a"));
    const p2 = props(makeItem("a"), { onUpdateQty: vi.fn() });
    expect(categoriesEqual(p1, p2)).toBe(false);
  });
});

describe("ItemRow memo render", () => {
  it("totalPrice mudou: DOM reflete o novo total", () => {
    const view = render(
      <ItemRow {...props(makeItem("a", { price: 5, qty: 1, totalPrice: 5 }))} />,
    );
    expect(view.container.textContent).toContain("R$\u00A05,00");

    view.rerender(
      <ItemRow {...props(makeItem("a", { price: 8, qty: 1, totalPrice: 8 }))} />,
    );
    expect(view.container.textContent).toContain("R$\u00A08,00");
  });

  it("qty mudou: DOM reflete a nova quantidade", () => {
    const view = render(<ItemRow {...props(makeItem("a", { qty: 1 }))} />);

    view.rerender(<ItemRow {...props(makeItem("a", { qty: 2 }))} />);

    expect(view.container.textContent).toContain("2");
  });
});
