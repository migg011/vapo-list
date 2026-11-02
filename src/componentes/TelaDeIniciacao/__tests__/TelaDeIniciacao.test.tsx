import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { TelaDeIniciacao } from "@/componentes/TelaDeIniciacao/TelaDeIniciacao";
import type { SalaDoIndice } from "@/servicos/salas/indiceDeSalas";

function sala(idDaSala: string, rotulo: string): SalaDoIndice {
  return { idDaSala, rotulo, papel: "dono", criadaEm: 1, atualizadaEm: 1 };
}

function props(
  overrides: Partial<Parameters<typeof TelaDeIniciacao>[0]> = {},
): Parameters<typeof TelaDeIniciacao>[0] {
  return {
    onCreate: vi.fn(),
    onJoin: vi.fn(async () => undefined),
    isCreating: false,
    isJoining: false,
    canCreate: true,
    salas: [],
    onSelecionarSala: vi.fn(),
    ...overrides,
  };
}

describe("TelaDeIniciacao — suas salas", () => {
  it("lista as salas do índice com rótulo e código", () => {
    render(
      <TelaDeIniciacao
        {...props({
          salas: [sala("AAAA-AAAA", "mercado"), sala("BBBB-BBBB", "contas")],
        })}
      />,
    );

    expect(screen.getByText("Suas salas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^mercado/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^contas/ })).toBeInTheDocument();
    expect(screen.getByText("AAAA-AAAA")).toBeInTheDocument();
    expect(screen.getByText("BBBB-BBBB")).toBeInTheDocument();
  });

  it("clicar na sala retoma ela sem digitar o código", () => {
    const onSelecionarSala = vi.fn();
    render(
      <TelaDeIniciacao
        {...props({
          salas: [sala("AAAA-AAAA", "mercado"), sala("BBBB-BBBB", "contas")],
          onSelecionarSala,
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^contas/ }));

    expect(onSelecionarSala).toHaveBeenCalledWith("BBBB-BBBB");
  });

  it("sem salas no índice, a seção nem aparece", () => {
    render(<TelaDeIniciacao {...props()} />);

    expect(screen.queryByText("Suas salas")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /AAAA-AAAA/ }),
    ).not.toBeInTheDocument();
  });

  it("sala com rótulo igual ao código não repete o código", () => {
    render(
      <TelaDeIniciacao
        {...props({ salas: [sala("CCCC-CCCC", "CCCC-CCCC")] })}
      />,
    );

    expect(screen.getAllByText("CCCC-CCCC")).toHaveLength(1);
  });

  it("entrar por código continua funcionando com as salas listadas", async () => {
    const onJoin = vi.fn(async () => undefined);
    render(
      <TelaDeIniciacao
        {...props({ salas: [sala("AAAA-AAAA", "mercado")], onJoin })}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Código da lista (ABCD-1234)"), {
      target: { value: "zzzz-zzzz" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));
    });

    expect(onJoin).toHaveBeenCalledWith("ZZZZ-ZZZZ");
  });
});
