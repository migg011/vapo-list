import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { GerenciadorDeSalas } from "@/componentes/GerenciadorDeSalas/GerenciadorDeSalas";
import type { SalaDoIndice } from "@/servicos/salas/indiceDeSalas";
import { ErroDeValidacao } from "@/servicos/erros/erros";

const mockRegistrarDegradacao = vi.hoisted(() => vi.fn());

vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: mockRegistrarDegradacao,
}));

function sala(
  idDaSala: string,
  rotulo: string,
  atualizadaEm = 1,
): SalaDoIndice {
  return {
    idDaSala,
    rotulo,
    papel: "dono",
    criadaEm: 1,
    atualizadaEm,
  };
}

const SALAS = [sala("AAAA-AAAA", "mercado"), sala("BBBB-BBBB", "contas")];

function props(overrides: Record<string, unknown> = {}) {
  return {
    salas: SALAS,
    idDaSalaAtiva: "AAAA-AAAA",
    onTrocarDeSala: vi.fn(),
    onRenomearSala: vi.fn(),
    onCriarSala: vi.fn(async () => undefined),
    onEntrarNaSala: vi.fn(async () => undefined),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GerenciadorDeSalas — seletor", () => {
  it("lista as salas e marca a ativa", () => {
    render(<GerenciadorDeSalas {...props()} />);

    expect(screen.getByRole("button", { name: /^mercado/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("button", { name: /^contas/ })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("troca de sala ao clicar na sala inativa", () => {
    const onTrocarDeSala = vi.fn();
    render(<GerenciadorDeSalas {...props({ onTrocarDeSala })} />);

    fireEvent.click(screen.getByRole("button", { name: /^contas/ }));

    expect(onTrocarDeSala).toHaveBeenCalledWith("BBBB-BBBB");
  });

  it("mostra o código quando o rótulo é personalizado", () => {
    render(<GerenciadorDeSalas {...props()} />);

    expect(screen.getByText("AAAA-AAAA")).toBeInTheDocument();
    expect(screen.getByText("BBBB-BBBB")).toBeInTheDocument();
  });

  it("estado vazio convida a criar a primeira sala", () => {
    render(<GerenciadorDeSalas {...props({ salas: [] })} />);

    expect(
      screen.getByText(/Nenhuma sala ainda/i),
    ).toBeInTheDocument();
  });
});

describe("GerenciadorDeSalas — renomeio", () => {
  it("salva o rótulo novo e fecha a edição", () => {
    const onRenomearSala = vi.fn();
    render(<GerenciadorDeSalas {...props({ onRenomearSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Renomear contas" }));
    const campo = screen.getByLabelText("Novo nome para contas");
    fireEvent.change(campo, { target: { value: "  contas   da casa " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nome da sala" }));

    expect(onRenomearSala).toHaveBeenCalledWith(
      "BBBB-BBBB",
      "  contas   da casa ",
    );
    expect(screen.queryByLabelText("Novo nome para contas")).not.toBeInTheDocument();
  });

  it("rótulo inválido mostra a mensagem do domínio e não sai da edição", () => {
    const onRenomearSala = vi.fn(() => {
      throw new ErroDeValidacao("O rótulo da sala não pode ficar vazio.");
    });
    render(<GerenciadorDeSalas {...props({ onRenomearSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Renomear contas" }));
    fireEvent.change(screen.getByLabelText("Novo nome para contas"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nome da sala" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "O rótulo da sala não pode ficar vazio.",
    );
    expect(screen.getByLabelText("Novo nome para contas")).toBeInTheDocument();
  });

  it("Escape cancela a edição sem chamar o domínio", () => {
    const onRenomearSala = vi.fn();
    render(<GerenciadorDeSalas {...props({ onRenomearSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Renomear contas" }));
    fireEvent.keyDown(screen.getByLabelText("Novo nome para contas"), {
      key: "Escape",
    });

    expect(onRenomearSala).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Novo nome para contas")).not.toBeInTheDocument();
  });
});

describe("GerenciadorDeSalas — criação", () => {
  it("cria a sala com o rótulo informado e fecha o diálogo", async () => {
    const onCriarSala = vi.fn(async () => undefined);
    render(<GerenciadorDeSalas {...props({ onCriarSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Nova sala ou entrar" }));
    fireEvent.change(screen.getByLabelText("Nome da sala"), {
      target: { value: "documentos" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar sala" }));

    await waitFor(() => {
      expect(onCriarSala).toHaveBeenCalledWith("documentos");
    });
    await waitFor(() => {
      expect(screen.queryByLabelText("Nome da sala")).not.toBeInTheDocument();
    });
  });

  it("sem rótulo cria com undefined (o seletor usa o código)", async () => {
    const onCriarSala = vi.fn(async () => undefined);
    render(<GerenciadorDeSalas {...props({ onCriarSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Nova sala ou entrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar sala" }));

    await waitFor(() => {
      expect(onCriarSala).toHaveBeenCalledWith(undefined);
    });
  });

  it("rótulo com HTML é recusado ANTES de criar", async () => {
    const onCriarSala = vi.fn(async () => undefined);
    render(<GerenciadorDeSalas {...props({ onCriarSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Nova sala ou entrar" }));
    fireEvent.change(screen.getByLabelText("Nome da sala"), {
      target: { value: "<b>mercado</b>" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar sala" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "não pode conter < ou >",
    );
    expect(onCriarSala).not.toHaveBeenCalled();
  });

  it("falha da criação vira mensagem em PT-BR, registra a degradação e mantém o diálogo", async () => {
    const onCriarSala = vi.fn(async () => {
      throw new Error("Firebase não disponível");
    });
    render(<GerenciadorDeSalas {...props({ onCriarSala })} />);

    fireEvent.click(screen.getByRole("button", { name: "Nova sala ou entrar" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar sala" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível criar a sala. Tente novamente.",
    );
    expect(mockRegistrarDegradacao).toHaveBeenCalledWith(
      expect.objectContaining({ modulo: "DialogoCriarOuEntrarNaSala" }),
    );
    expect(screen.getByLabelText("Nome da sala")).toBeInTheDocument();
  });
});
