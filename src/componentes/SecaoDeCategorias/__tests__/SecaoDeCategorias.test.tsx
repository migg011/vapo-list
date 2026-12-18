import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import SecaoDeCategorias from "@/componentes/SecaoDeCategorias/SecaoDeCategorias";
import type { Item, Categoria } from "@/tipos";
import type { PropsDaLinhaDeItem } from "@/servicos/analises/comparacaoDeCategorias";

const { rowRenderCalls } = vi.hoisted(() => ({ rowRenderCalls: [] as string[] }));

vi.mock("@/componentes/LinhaDeItem/LinhaDeItem", async (importOriginal) => {
  const ReactModule = await import("react");
  const { compararCategorias } = await import("@/servicos/analises/comparacaoDeCategorias");
  await importOriginal<typeof import("@/componentes/LinhaDeItem/LinhaDeItem")>();
  const RowSpy = ({ item }: PropsDaLinhaDeItem) => {
    rowRenderCalls.push(item.id);
    return ReactModule.createElement("div", null, item.name);
  };
  return {
    default: ReactModule.memo(RowSpy, compararCategorias),
  };
});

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
const ITEM_HANDLERS = {
  onToggleBought: vi.fn(),
  onToggleSkip: vi.fn(),
  onUpdateQty: vi.fn(),
  onRemove: vi.fn(),
  onRequestRemove: vi.fn(),
  onChangeCategory: vi.fn(),
  onUpdatePrice: vi.fn(),
  onUpdateName: vi.fn(),
  onAlternarCompradoDaCategoria: vi.fn(async () => undefined),
};

function renderSection(items: Item[], handlers = ITEM_HANDLERS, idDestacado: string | null = null) {
  return render(
    <SecaoDeCategorias
      category={CATEGORY}
      items={items}
      categories={[CATEGORY]}
      idDestacado={idDestacado}
      handlers={handlers}
    />,
  );
}

beforeEach(() => {
  rowRenderCalls.length = 0;
  vi.clearAllMocks();
});

describe("SecaoDeCategorias memo", () => {
  it("rerender com as MESMAS referências de item: zero re-renders nas linhas", () => {
    const items = [makeItem("a"), makeItem("b")];

    const view = renderSection(items);
    rowRenderCalls.length = 0;

    view.rerender(
      <SecaoDeCategorias
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        idDestacado={null}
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
      <SecaoDeCategorias
        category={CATEGORY}
        items={changed}
        categories={[CATEGORY]}
        idDestacado={null}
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
      <SecaoDeCategorias
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        idDestacado={null}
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
      onAlternarCompradoDaCategoria: vi.fn(async () => undefined),
    });

    const view = renderSection(items, freshHandlers());
    rowRenderCalls.length = 0;

    view.rerender(
      <SecaoDeCategorias
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        idDestacado={null}
        handlers={freshHandlers()}
      />,
    );

    expect(rowRenderCalls).toEqual(["a", "b"]);
  });

  it("idDestacado mudou: só a linha afetada re-renderiza", () => {
    const items = [makeItem("a"), makeItem("b")];

    const view = renderSection(items, ITEM_HANDLERS, null);
    rowRenderCalls.length = 0;

    view.rerender(
      <SecaoDeCategorias
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        idDestacado="a"
        handlers={ITEM_HANDLERS}
      />,
    );

    expect(rowRenderCalls).toEqual(["a"]);
  });

  it("idDestacado for o item de OUTRA seção: nenhuma linha desta seção re-renderiza", () => {
    const items = [makeItem("a"), makeItem("b")];

    const view = renderSection(items, ITEM_HANDLERS, null);
    rowRenderCalls.length = 0;

    // O destaque vai para "z", que não pertence a esta seção: antes e
    // depois TODAS as linhas daqui vêem highlighted=false — o memo da
    // seção inteira deve bailar (no app real há N seções assumindo isso).
    view.rerender(
      <SecaoDeCategorias
        category={CATEGORY}
        items={items}
        categories={[CATEGORY]}
        idDestacado="z"
        handlers={ITEM_HANDLERS}
      />,
    );

    expect(rowRenderCalls).toEqual([]);
  });
});

describe("SecaoDeCategorias — checkbox de lote por categoria", () => {
  function checkboxDoLote() {
    return screen.getByRole("checkbox", {
      name: "Marcar ou desmarcar itens de Mercado",
    });
  }

  it("nenhum comprado: desmarcado (aria-checked=false)", () => {
    renderSection([makeItem("a"), makeItem("b")]);

    expect(checkboxDoLote()).toHaveAttribute("aria-checked", "false");
    expect(checkboxDoLote()).not.toBeDisabled();
  });

  it("misto: estado parcial (aria-checked=mixed)", () => {
    renderSection([
      makeItem("a", { status: "bought" }),
      makeItem("b", { status: "pending" }),
    ]);

    expect(checkboxDoLote()).toHaveAttribute("aria-checked", "mixed");
  });

  it("todos comprados: marcado (aria-checked=true)", () => {
    renderSection([
      makeItem("a", { status: "bought" }),
      makeItem("b", { status: "bought" }),
    ]);

    expect(checkboxDoLote()).toHaveAttribute("aria-checked", "true");
  });

  it("só itens ignorados: desabilitado e não participa do lote", () => {
    renderSection([makeItem("a", { status: "skip" })]);

    expect(checkboxDoLote()).toBeDisabled();
    expect(checkboxDoLote()).toHaveAttribute("aria-checked", "false");
  });

  it("clique dispara a mutação do lote com o id da categoria", () => {
    const onAlternarCompradoDaCategoria = vi.fn(async () => undefined);
    renderSection([makeItem("a")], {
      ...ITEM_HANDLERS,
      onAlternarCompradoDaCategoria,
    });

    fireEvent.click(checkboxDoLote());

    expect(onAlternarCompradoDaCategoria).toHaveBeenCalledTimes(1);
    expect(onAlternarCompradoDaCategoria).toHaveBeenCalledWith("mercado");
  });

  it("checkbox desabilitado não dispara a mutação", () => {
    renderSection([makeItem("a", { status: "skip" })]);

    fireEvent.click(checkboxDoLote());

    expect(ITEM_HANDLERS.onAlternarCompradoDaCategoria).not.toHaveBeenCalled();
  });
});
