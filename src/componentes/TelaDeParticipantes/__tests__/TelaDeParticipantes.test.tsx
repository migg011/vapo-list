import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ErroDePersistencia } from "@/servicos/erros/erros";
import { acompanharParticipantesDaSala } from "@/servicos/persistencia/participantesDaSala";
import { TelaDeParticipantes } from "../TelaDeParticipantes";

vi.mock("@/servicos/persistencia/participantesDaSala", () => ({ acompanharParticipantesDaSala: vi.fn() }));
vi.mock("@/utilitarios/registroDeDegradacao", () => ({ registrarDegradacao: vi.fn() }));
vi.mock("@/ganchos/modelos/useIdentidade", () => ({ useIdentidade: () => ({ tipo: "carregada", identidade: null }) }));
vi.mock("@/servicos/persistencia/gestaoDeParticipantes", () => ({ acompanharBloqueios: vi.fn(() => () => undefined) }));
vi.mock("@/ganchos/modelos/usePresencasDaSala", () => ({ usePresencasDaSala: () => new Set(["atual"]) }));
vi.mock("@/biblioteca/useAutenticacao", () => ({ useAutenticacao: () => ({ user: null }) }));

const acompanhar = vi.mocked(acompanharParticipantesDaSala);
const cancelar = vi.fn();
const PROPRIEDADES = {
  idDaSala: "SALA-1", idDoDonoDaSala: "dono", idDaPessoaAtual: "atual",
  estaOnline: true, aoAbrirMenu: vi.fn(), aoVoltarParaLista: vi.fn(),
};

beforeEach(() => {
  acompanhar.mockReset();
  cancelar.mockClear();
  acompanhar.mockReturnValue(cancelar);
});

it("distingue homônimos pelo vínculo e oculta a consulta quando o aparelho está sem conexão", () => {
  const tela = render(<TelaDeParticipantes {...PROPRIEDADES} />);
  act(() => acompanhar.mock.calls[0][1]([{ id: "dono", nome: "Ana" }, { id: "atual", nome: "Ana" }]));
  const linhas = within(screen.getByRole("list", { name: "Pessoas com acesso à lista" })).getAllByRole("listitem");
  expect(within(screen.getByRole("region", { name: "Vendo agora" })).getByRole("listitem")).toHaveTextContent("Ana · #atual");
  expect(within(linhas[0]).getByText("#dono")).toBeVisible();
  expect(within(linhas[0]).getByText("Dono da lista")).toBeVisible();
  expect(within(linhas[0]).queryByText("Você")).not.toBeInTheDocument();
  expect(within(linhas[1]).getByText("Contribuidor")).toBeVisible();
  expect(within(linhas[1]).getByText("Você")).toBeVisible();
  expect(within(linhas[1]).getByText("Com a lista aberta")).toBeVisible();
  expect(within(linhas[0]).queryByText("Com a lista aberta")).not.toBeInTheDocument();

  tela.rerender(<TelaDeParticipantes {...PROPRIEDADES} estaOnline={false} />);
  expect(screen.getByRole("status")).toHaveTextContent("Conecte-se");
  expect(screen.queryByRole("list")).not.toBeInTheDocument();
});

it("permite refazer a consulta e encerra a inscrição anterior", () => {
  render(<TelaDeParticipantes {...PROPRIEDADES} />);
  act(() => acompanhar.mock.calls[0][2](new ErroDePersistencia("Consulta recusada.")));
  expect(screen.getByRole("alert")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(cancelar).toHaveBeenCalledOnce();
  expect(screen.getByRole("status")).toHaveTextContent("Carregando participantes");
  act(() => acompanhar.mock.calls[0][1]([{ id: "antigo", nome: "Pessoa antiga" }]));
  expect(screen.queryByText("Pessoa antiga")).not.toBeInTheDocument();
  act(() => acompanhar.mock.calls[1][1]([]));
  expect(screen.getByText("Nenhum participante disponível.")).toBeVisible();
});
