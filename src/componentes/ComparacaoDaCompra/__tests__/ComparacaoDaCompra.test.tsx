import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ComparacaoDaCompra } from "../ComparacaoDaCompra";
import type { ItemDoHistorico } from "@/tipos";

const PLANEJADO: ItemDoHistorico = {
  id: "p1", name: "Leite", qty: 2, status: "pending", categoryId: "laticinios",
};

describe("comparação da compra na interface", () => {
  it("mostra o biscoito sabor leite sem sugerir o leite planejado e mantém sua quantidade", () => {
    render(<ComparacaoDaCompra planejados={[PLANEJADO]} comprados={[
      { ...PLANEJADO, id: "b1", name: "Biscoito Marca Alfa Sabor Leite 250 g", qty: 1, totalPrice: 3.75, status: "bought" },
    ]} />);
    expect(screen.queryByText(/A conferir ·/)).not.toBeInTheDocument();
    expect(screen.getByText("Comprados sem correspondência · 1")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Na lista, sem compra confirmada" }))
      .getByText("Leite · Qtd. 2")).toBeInTheDocument();
    expect(screen.getByText(/As sugestões exigem o mesmo tipo de produto/)).toBeInTheDocument();
    expect(PLANEJADO.qty).toBe(2);
  });

  it("mostra a descrição fiscal como uma correspondência a conferir e preserva a quantidade planejada", () => {
    render(<ComparacaoDaCompra planejados={[PLANEJADO]} comprados={[
      { ...PLANEJADO, id: "c1", name: "Leite Tirol 1 l", qty: 1, totalPrice: 5, status: "bought" },
    ]} />);
    expect(screen.getByText("A conferir · 1")).toBeInTheDocument();
    expect(screen.getByText("Na lista · Leite · Qtd. 2")).toBeInTheDocument();
    expect(screen.getByText("Na lista, sem compra confirmada · 1")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "A conferir" })).getByText("Leite Tirol 1 l")).toBeInTheDocument();
  });

  it("explica a ausência de planejamento em uma nota antiga", () => {
    render(<ComparacaoDaCompra comprados={[PLANEJADO]} />);
    expect(screen.getByText("A lista anterior à leitura desta nota não está disponível para comparação.")).toBeInTheDocument();
    expect(screen.queryByText("Comprados sem correspondência · 1")).not.toBeInTheDocument();
  });

  it("distingue uma lista vazia de um planejamento ausente", () => {
    render(<ComparacaoDaCompra planejados={[]} comprados={[PLANEJADO]} />);
    expect(screen.getByText("A lista estava vazia quando esta nota foi processada.")).toBeInTheDocument();
    expect(screen.getByText("Comprados sem correspondência · 1")).toBeInTheDocument();
  });

  it("permite confirmar e desfazer sem alterar o item planejado", () => {
    const comprado = { ...PLANEJADO, id: "c1", name: "Leite Marca Alfa 1 l", status: "bought" as const };
    const aoAlterarCorrespondencia = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<ComparacaoDaCompra
      planejados={[PLANEJADO]}
      comprados={[comprado]}
      aoAlterarCorrespondencia={aoAlterarCorrespondencia}
    />);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar este item" }));
    expect(aoAlterarCorrespondencia).toHaveBeenCalledWith({
      idDoComprado: "c1", idDoPlanejado: "p1", idAnterior: null,
    });

    rerender(<ComparacaoDaCompra
      planejados={[PLANEJADO]}
      comprados={[comprado]}
      correspondencias={{ c1: "p1" }}
      aoAlterarCorrespondencia={aoAlterarCorrespondencia}
    />);
    expect(screen.getByText("Confirmados · 1")).toBeInTheDocument();
    expect(screen.queryByText("Na lista, sem compra confirmada · 1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(aoAlterarCorrespondencia).toHaveBeenLastCalledWith({
      idDoComprado: "c1", idDoPlanejado: null, idAnterior: "p1",
    });
    expect(PLANEJADO).toMatchObject({ qty: 2, status: "pending" });
  });
});
