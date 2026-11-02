/**
 * DialogoCriarOuEntrarNaSala — seletor dual do menu lateral: criar uma sala
 * personalizada OU entrar numa existente por código. A validação de FORMATO
 * é local (fonte única `validarCodigoDeSala`); a validação do DOCUMENTO
 * (sala existe e não foi deletada) vem do orquestrador via `onEntrar`, que
 * rejeita — o diálogo mostra a causa em PT-BR, registra a degradação e
 * permanece aberto.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  DialogoCriarOuEntrarNaSala,
} from "@/componentes/DialogoCriarOuEntrarNaSala/DialogoCriarOuEntrarNaSala";
import { ErroDeValidacao } from "@/servicos/erros/erros";

const mockRegistrarDegradacao = vi.hoisted(() => vi.fn());

vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: mockRegistrarDegradacao,
}));

function props(overrides: Record<string, unknown> = {}) {
  return {
    aberto: true,
    onOpenChange: vi.fn(),
    onConfirmar: vi.fn(async () => undefined),
    onEntrar: vi.fn(async () => undefined),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DialogoCriarOuEntrarNaSala — modos", () => {
  it("abre no modo criar com o campo de rótulo", () => {
    render(<DialogoCriarOuEntrarNaSala {...props()} />);

    expect(screen.getByLabelText("Nome da sala")).toBeInTheDocument();
    expect(screen.queryByLabelText("Código da sala")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Criar nova sala" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Entrar com código" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("alternar para entrar troca o campo e o destaque do modo", () => {
    render(<DialogoCriarOuEntrarNaSala {...props()} />);

    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));

    expect(screen.getByLabelText("Código da sala")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nome da sala")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entrar com código" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("reabrir volta ao modo criar com os campos limpos", () => {
    const { rerender } = render(<DialogoCriarOuEntrarNaSala {...props()} />);

    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da sala"), {
      target: { value: "ABCD-EFGH" },
    });

    rerender(<DialogoCriarOuEntrarNaSala {...props({ aberto: false })} />);
    rerender(<DialogoCriarOuEntrarNaSala {...props()} />);

    expect(screen.getByLabelText("Nome da sala")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    expect(screen.getByLabelText("Código da sala")).toHaveValue("");
  });
});

describe("DialogoCriarOuEntrarNaSala — criar", () => {
  it("cria com o rótulo validado e fecha", async () => {
    const onConfirmar = vi.fn(async () => undefined);
    const onOpenChange = vi.fn();
    render(
      <DialogoCriarOuEntrarNaSala {...props({ onConfirmar, onOpenChange })} />,
    );

    fireEvent.change(screen.getByLabelText("Nome da sala"), {
      target: { value: "  mercado  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar sala" }));

    await waitFor(() => expect(onConfirmar).toHaveBeenCalledWith("mercado"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("falha da criação vira mensagem em PT-BR, registra a degradação e mantém o diálogo", async () => {
    const onConfirmar = vi.fn(async () => {
      throw new Error("Firebase não disponível");
    });
    render(<DialogoCriarOuEntrarNaSala {...props({ onConfirmar })} />);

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

describe("DialogoCriarOuEntrarNaSala — entrar", () => {
  it("código com formato inválido é recusado ANTES de consultar a sala", () => {
    const onEntrar = vi.fn(async () => undefined);
    render(<DialogoCriarOuEntrarNaSala {...props({ onEntrar })} />);

    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da sala"), {
      target: { value: "abc" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Código inválido — use apenas letras, números e hífens",
    );
    expect(onEntrar).not.toHaveBeenCalled();
    expect(mockRegistrarDegradacao).not.toHaveBeenCalled();
  });

  it("código válido é normalizado (maiúsculas e sem espaços) e entregue ao orquestrador", async () => {
    const onEntrar = vi.fn(async () => undefined);
    const onOpenChange = vi.fn();
    render(<DialogoCriarOuEntrarNaSala {...props({ onEntrar, onOpenChange })} />);

    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da sala"), {
      target: { value: "  abcd-efgh  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));

    await waitFor(() => expect(onEntrar).toHaveBeenCalledWith("ABCD-EFGH"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("sala inexistente mostra a causa em PT-BR, registra a degradação e mantém o diálogo", async () => {
    const onEntrar = vi.fn(async () => {
      throw new Error("Lista não encontrada");
    });
    const onOpenChange = vi.fn();
    render(<DialogoCriarOuEntrarNaSala {...props({ onEntrar, onOpenChange })} />);

    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da sala"), {
      target: { value: "ZZZZ-ZZZZ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sala não encontrada. Confira o código e tente novamente.",
    );
    expect(mockRegistrarDegradacao).toHaveBeenCalledWith(
      expect.objectContaining({ modulo: "DialogoCriarOuEntrarNaSala" }),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Código da sala")).toBeInTheDocument();
  });

  it("falha de rede desconhecida vira mensagem genérica em PT-BR", async () => {
    const onEntrar = vi.fn(async () => {
      throw new Error("Firebase não disponível");
    });
    render(<DialogoCriarOuEntrarNaSala {...props({ onEntrar })} />);

    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da sala"), {
      target: { value: "ABCD-EFGH" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível entrar na sala. Tente novamente.",
    );
  });

  it("validação do orquestrador aparece literal na mensagem", async () => {
    const onEntrar = vi.fn(async () => {
      throw new ErroDeValidacao("Código de sala vazio.");
    });
    render(<DialogoCriarOuEntrarNaSala {...props({ onEntrar })} />);

    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da sala"), {
      target: { value: "ABCD-EFGH" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Código de sala vazio.",
    );
  });

  it("trocar de modo durante o processamento está bloqueado", async () => {
    let liberar: (() => void) | undefined;
    const onEntrar = vi.fn(
      () =>
        new Promise<void>((resolver) => {
          liberar = resolver;
        }),
    );
    render(<DialogoCriarOuEntrarNaSala {...props({ onEntrar })} />);

    fireEvent.click(screen.getByRole("button", { name: "Entrar com código" }));
    fireEvent.change(screen.getByLabelText("Código da sala"), {
      target: { value: "ABCD-EFGH" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar na sala" }));

    await waitFor(() => expect(onEntrar).toHaveBeenCalled());
    const botaoDeCriar = screen.getByRole("button", { name: "Criar nova sala" });
    expect(botaoDeCriar).toBeDisabled();

    liberar?.();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Criar nova sala" })).toBeEnabled();
    });
  });
});
