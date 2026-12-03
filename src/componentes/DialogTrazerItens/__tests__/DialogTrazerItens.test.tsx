import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DialogTrazerItens } from "../DialogTrazerItens";
import type { ItemDoHistorico } from "@/tipos";

const espiao = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: espiao.showToast }),
}));

const ITENS: ItemDoHistorico[] = [
  {
    id: "nfce-chave-L0",
    name: "Leite integral 1 l",
    categoryId: "laticinios",
    qty: 2,
    status: "bought",
    price: 6.25,
    totalPrice: 12.5,
  },
  {
    id: "nfce-chave-L1",
    name: "Arroz branco 5 kg",
    categoryId: "mercearia",
    qty: 1,
    status: "bought",
    price: 24.9,
    totalPrice: 24.9,
  },
];

function montar(aoConfirmar = vi.fn().mockResolvedValue({ trazidos: 2, falhas: 0 })) {
  const onOpenChange = vi.fn();
  render(
    <DialogTrazerItens
      open
      onOpenChange={onOpenChange}
      itens={ITENS}
      aoConfirmar={aoConfirmar}
    />,
  );
  return { aoConfirmar, onOpenChange };
}

describe("DialogTrazerItens", () => {
  beforeEach(() => {
    espiao.showToast.mockClear();
  });

  it("abre com todos os itens da compra e nenhum marcado", () => {
    montar();

    expect(screen.getByRole("checkbox", { name: /Leite integral 1 l/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Arroz branco 5 kg/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Trazer 0 itens" })).toBeDisabled();
  });

  it("marca todos ao selecionar e desmarca ao limpar", () => {
    montar();

    fireEvent.click(screen.getByRole("button", { name: "Selecionar todos" }));
    expect(screen.getByRole("checkbox", { name: /Leite integral 1 l/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Arroz branco 5 kg/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Trazer 2 itens" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(screen.getByRole("checkbox", { name: /Leite integral 1 l/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Trazer 0 itens" })).toBeDisabled();
  });

  it("confirma só os itens marcados e avisa quantos foram trazidos", async () => {
    const { aoConfirmar, onOpenChange } = montar(
      vi.fn().mockResolvedValue({ trazidos: 1, falhas: 0 }),
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /Leite integral 1 l/ }));
    fireEvent.click(screen.getByRole("button", { name: "Trazer 1 item" }));

    await waitFor(() => expect(aoConfirmar).toHaveBeenCalledWith(["nfce-chave-L0"]));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(espiao.showToast).toHaveBeenCalledWith("1 item trazido para a lista");
  });

  it("fecha sem confirmar quando o usuário cancela", () => {
    const { aoConfirmar, onOpenChange } = montar();

    fireEvent.click(screen.getByRole("checkbox", { name: /Leite integral 1 l/ }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(aoConfirmar).not.toHaveBeenCalled();
  });

  it("avisa a falha e mantém o diálogo aberto quando nada foi trazido", async () => {
    const { onOpenChange } = montar(vi.fn().mockResolvedValue({ trazidos: 0, falhas: 1 }));

    fireEvent.click(screen.getByRole("checkbox", { name: /Leite integral 1 l/ }));
    fireEvent.click(screen.getByRole("button", { name: "Trazer 1 item" }));

    await waitFor(() =>
      expect(espiao.showToast).toHaveBeenCalledWith(
        "1 item não pôde ser trazido.",
        "erro",
      ),
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
