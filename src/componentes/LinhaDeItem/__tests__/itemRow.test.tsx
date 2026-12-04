import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import LinhaDeItem from "@/componentes/LinhaDeItem/LinhaDeItem";
import { compararCategorias, type PropsDaLinhaDeItem } from "@/servicos/analises/comparacaoDeCategorias";
import type { Item, Categoria } from "@/tipos";
import type { EstimativaDoItem } from "@/servicos/analises/estimativaDaLista";

const CATEGORY: Categoria = { id: "mercado", name: "Mercado", color: "#f00" };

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

function props(item: Item, overrides: Partial<PropsDaLinhaDeItem> = {}): PropsDaLinhaDeItem {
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

describe("LinhaDeItem memo comparator (compararCategorias)", () => {
  it("mesmas referências: igual (bailout)", () => {
    const item = makeItem("a");
    expect(compararCategorias(props(item), props(item))).toBe(true);
  });

  it("mudança só de metadados (semanticVersion): igual (bailout)", () => {
    expect(
      compararCategorias(
        props(makeItem("a", { semanticVersion: 1 })),
        props(makeItem("a", { semanticVersion: 2 })),
      ),
    ).toBe(true);
  });

  it("mudança só de metadados (canonicalName): igual (bailout)", () => {
    expect(
      compararCategorias(
        props(makeItem("a", { canonicalName: "Arroz" })),
        props(makeItem("a", { canonicalName: "Arroz Tipo 1" })),
      ),
    ).toBe(true);
  });

  it("totalPrice mudou: diferente (re-render)", () => {
    expect(
      compararCategorias(
        props(makeItem("a", { price: 5, qty: 1, totalPrice: 5 })),
        props(makeItem("a", { price: 5, qty: 1, totalPrice: 8 })),
      ),
    ).toBe(false);
  });

  it("qty mudou: diferente (re-render)", () => {
    expect(
      compararCategorias(
        props(makeItem("a", { qty: 1 })),
        props(makeItem("a", { qty: 2 })),
      ),
    ).toBe(false);
  });

  it("price mudou: diferente (re-render)", () => {
    expect(
      compararCategorias(
        props(makeItem("a", { price: 5 })),
        props(makeItem("a", { price: 6 })),
      ),
    ).toBe(false);
  });

  it("status mudou: diferente (re-render)", () => {
    expect(
      compararCategorias(
        props(makeItem("a", { status: "pending" })),
        props(makeItem("a", { status: "bought" })),
      ),
    ).toBe(false);
  });

  it("categorias mudaram: diferente (re-render)", () => {
    const p1 = props(makeItem("a"));
    const p2 = props(makeItem("a"));
    p2.categories = [{ id: "outros", name: "Outros", color: "#0f0" }];
    expect(compararCategorias(p1, p2)).toBe(false);
  });

  it("handler object novo (não memoizado): diferente (re-render)", () => {
    const p1 = props(makeItem("a"));
    const p2 = props(makeItem("a"), { onUpdateQty: vi.fn() });
    expect(compararCategorias(p1, p2)).toBe(false);
  });
});

describe("LinhaDeItem memo render", () => {
  it("totalPrice mudou: DOM reflete o novo total", () => {
    const view = render(
      <LinhaDeItem {...props(makeItem("a", { price: 5, qty: 1, totalPrice: 5 }))} />,
    );
    expect(view.container.textContent).toContain("R$\u00A05,00");

    view.rerender(
      <LinhaDeItem {...props(makeItem("a", { price: 8, qty: 1, totalPrice: 8 }))} />,
    );
    expect(view.container.textContent).toContain("R$\u00A08,00");
  });

  it("qty mudou: DOM reflete a nova quantidade", () => {
    const view = render(<LinhaDeItem {...props(makeItem("a", { qty: 1 }))} />);

    view.rerender(<LinhaDeItem {...props(makeItem("a", { qty: 2 }))} />);

    expect(view.container.textContent).toContain("2");
  });
});

describe("LinhaDeItem passo fracionário (P2 do §11)", () => {
  it("quantidade fracionária aparece no padrão brasileiro (1,5)", () => {
    const view = render(<LinhaDeItem {...props(makeItem("a", { qty: 1.5 }))} />);
    expect(view.container.textContent).toContain("1,5");
  });

  it("menos em item fracionário devolve −0,25 ao gancho", () => {
    const onUpdateQty = vi.fn();
    const view = render(
      <LinhaDeItem {...props(makeItem("a", { qty: 1.5 }), { onUpdateQty })} />,
    );
    view.getByRole("button", { name: "Diminuir quantidade" }).click();
    expect(onUpdateQty).toHaveBeenCalledWith("a", -0.25);
  });

  it("menos abaixo do próprio passo remove o item (qty 0,25)", () => {
    const onRemove = vi.fn();
    const onUpdateQty = vi.fn();
    const view = render(
      <LinhaDeItem {...props(makeItem("a", { qty: 0.25 }), { onRemove, onUpdateQty })} />,
    );
    view.getByRole("button", { name: "Remover item" }).click();
    expect(onRemove).toHaveBeenCalledWith("a");
    expect(onUpdateQty).not.toHaveBeenCalled();
  });

  it("mais em item fracionário devolve +0,25 ao gancho", () => {
    const onUpdateQty = vi.fn();
    const view = render(
      <LinhaDeItem {...props(makeItem("a", { qty: 0.97 }), { onUpdateQty })} />,
    );
    view.getByRole("button", { name: "Aumentar quantidade" }).click();
    expect(onUpdateQty).toHaveBeenCalledWith("a", 0.25);
  });
});

const ESTIMATIVA: EstimativaDoItem = {
  itemId: "a",
  produtoChave: "produto",
  nomeProduto: "Item a",
  categoriaId: "mercado",
  qtyPlanejada: 1,
  precoMediano: 12.5,
  faixa: { min: 12.5, max: 12.5 },
  contagem: 2,
  escopoUsado: "todasLojas",
  dataMaisRecente: "2026-06-10",
  degradacao: "mediana",
};

describe("LinhaDeItem estimativa por item (US-21)", () => {
  it("mostra a dica ao expandir quando há estimativa", () => {
    const view = render(<LinhaDeItem {...props(makeItem("a"), { estimativaItem: ESTIMATIVA })} />);

    fireEvent.click(view.getByRole("button", { name: "Expandir detalhes" }));

    expect(view.container.textContent).toContain("R$\u00A012,50/un");
    expect(view.container.textContent).toContain(
      "Mediana de 2 compras em lojas visitadas",
    );
  });

  it("sem estimativa não mostra a dica (igual ao comportamento anterior)", () => {
    const view = render(<LinhaDeItem {...props(makeItem("a"))} />);

    fireEvent.click(view.getByRole("button", { name: "Expandir detalhes" }));

    expect(view.container.textContent).not.toContain("/un");
  });

  it("a estimativa não altera o valor do input de preço", () => {
    const item = makeItem("a", { price: 7 });
    const view = render(<LinhaDeItem {...props(item, { estimativaItem: ESTIMATIVA })} />);

    fireEvent.click(view.getByRole("button", { name: "Expandir detalhes" }));
    const input = view.getByLabelText("Preço unitário de Item a") as HTMLInputElement;

    expect(input.value).toBe("7");
  });

  it("item pendente sem preço já aparece com o preço estimado", () => {
    const item = makeItem("a", { qty: 2 });
    const view = render(<LinhaDeItem {...props(item, { estimativaItem: ESTIMATIVA })} />);

    expect(view.container.textContent).toContain("≈");
    expect(view.container.textContent).toContain("R$\u00A025,00");

    fireEvent.click(view.getByRole("button", { name: "Expandir detalhes" }));
    const input = view.getByLabelText("Preço unitário estimado de Item a") as HTMLInputElement;
    expect(input.value).toBe("12.5");
    expect(input.title).toContain("Mediana de 2 compras em lojas visitadas");
    expect(HANDLERS.onUpdatePrice).not.toHaveBeenCalled();
  });

  it("item pausado não recebe preço estimado", () => {
    const item = makeItem("a", { status: "skip" });
    const view = render(<LinhaDeItem {...props(item, { estimativaItem: ESTIMATIVA })} />);

    expect(view.container.textContent).not.toContain("≈");
    expect(view.container.textContent).not.toContain("R$\u00A025,00");
  });

  it("total vindo de compra não é marcado como estimado", () => {
    const item = makeItem("a", { totalPrice: 9 });
    const view = render(<LinhaDeItem {...props(item, { estimativaItem: ESTIMATIVA })} />);

    expect(view.container.textContent).toContain("R$\u00A09,00");
    expect(view.container.textContent).not.toContain("≈");

    fireEvent.click(view.getByRole("button", { name: "Expandir detalhes" }));
    const input = view.getByLabelText("Preço unitário de Item a") as HTMLInputElement;
    expect(input.value).toBe("");
    expect(view.queryByRole("button", { name: "Usar o preço estimado de Item a" }))
      .not.toBeInTheDocument();
  });

  it("item pendente sem preço oferece aceitar a estimativa explicitamente", () => {
    const onUpdatePrice = vi.fn();
    const view = render(
      <LinhaDeItem {...props(makeItem("a"), { estimativaItem: ESTIMATIVA, onUpdatePrice })} />,
    );

    fireEvent.click(view.getByRole("button", { name: "Expandir detalhes" }));
    const botao = view.getByRole("button", { name: "Usar o preço estimado de Item a" });
    expect(botao.title).toContain("Mediana de 2 compras em lojas visitadas");

    fireEvent.click(botao);

    expect(onUpdatePrice).toHaveBeenCalledWith("a", 12.5);
  });

  it("item já com preço real não oferece aceitar a estimativa", () => {
    const view = render(
      <LinhaDeItem {...props(makeItem("a", { price: 7 }), { estimativaItem: ESTIMATIVA })} />,
    );

    fireEvent.click(view.getByRole("button", { name: "Expandir detalhes" }));

    expect(view.queryByRole("button", { name: "Usar o preço estimado de Item a" }))
      .not.toBeInTheDocument();
  });

  it("item pausado não oferece aceitar a estimativa", () => {
    const view = render(
      <LinhaDeItem {...props(makeItem("a", { status: "skip" }), { estimativaItem: ESTIMATIVA })} />,
    );

    fireEvent.click(view.getByRole("button", { name: "Expandir detalhes" }));

    expect(view.queryByRole("button", { name: "Usar o preço estimado de Item a" }))
      .not.toBeInTheDocument();
  });
});
