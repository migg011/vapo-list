import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useIdentidade } from "@/ganchos/modelos/useIdentidade";
import { trocarApelido } from "@/servicos/persistencia/identidades";
import { PainelDeIdentidade } from "../PainelDeIdentidade";

vi.mock("@/ganchos/modelos/useIdentidade", () => ({ useIdentidade: vi.fn() }));
vi.mock("@/biblioteca/useAutenticacao", () => ({ useAutenticacao: () => ({ user: null }) }));
vi.mock("@/servicos/persistencia/identidades", () => ({ criarIdentidade: vi.fn(), trocarApelido: vi.fn() }));

it("deixa trocar o apelido após o prazo e mantém o nome fixo somente para leitura", async () => {
  vi.mocked(useIdentidade).mockReturnValue({
    tipo: "carregada",
    identidade: { nomeFixo: "ana_compras", apelido: "Ana", proximaTrocaEm: Date.now() - 1000 },
  });
  vi.mocked(trocarApelido).mockResolvedValueOnce(undefined);

  render(<PainelDeIdentidade uid="ana" apelidoInicial="Nome antigo" />);
  fireEvent.click(screen.getByText("Meu perfil"));
  expect(screen.getByText("@ana_compras")).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "Nome fixo" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Apelido" }), { target: { value: "Aninha" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar apelido" }));
  await waitFor(() => expect(trocarApelido).toHaveBeenCalledWith("ana", "Aninha"));
});
