import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DialogoDeCompartilhamento } from "@/componentes/DialogoDeCompartilhamento/DialogoDeCompartilhamento";
import type { SalaDoIndice } from "@/servicos/salas/indiceDeSalas";
import type { PropsDoDialogoDeCompartilhamento } from "@/componentes/DialogoDeCompartilhamento/DialogoDeCompartilhamento";

/* ────────────────────────── Mocks ────────────────────────── */

const mockShowToast = vi.hoisted(() => vi.fn());
const mockDegradar = vi.hoisted(() => vi.fn());
const mockEscreverNaAreaDeTransferencia = vi.hoisted(() => vi.fn());

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: mockShowToast }),
}));

vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: mockDegradar,
}));

/* ────────────────────────── Helpers ──────────────────────── */

function sala(
  idDaSala: string,
  rotulo: string,
  papel: SalaDoIndice["papel"] = "dono",
): SalaDoIndice {
  return { idDaSala, rotulo, papel, criadaEm: 1, atualizadaEm: 1 };
}

const MERCADO = sala("AAAA-AAAA", "mercado");
const CONTAS = sala("BBBB-BBBB", "contas");
const DOCUMENTOS = sala("CCCC-CCCC", "documentos");

function gerarLinkDeConvite(idDaSala: string): string {
  return `https://vapolist.app/?sala=${idDaSala}`;
}

function props(
  overrides: Partial<PropsDoDialogoDeCompartilhamento> = {},
): PropsDoDialogoDeCompartilhamento {
  return {
    roomId: MERCADO.idDaSala,
    salas: [MERCADO, CONTAS],
    gerarLinkDeConvite,
    triggerLabel: "Compartilhar Lista",
    variant: "icon",
    ...overrides,
  };
}

function abrirDialogo(): void {
  fireEvent.click(screen.getByTitle("Compartilhar Lista"));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEscreverNaAreaDeTransferencia.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: mockEscreverNaAreaDeTransferencia },
    configurable: true,
  });
});

/* ────────────────────────── Tests ────────────────────────── */

describe("DialogoDeCompartilhamento — seletor de sala", () => {
  it("sem nenhuma sala do dono, o gatilho nem é renderizado", () => {
    render(<DialogoDeCompartilhamento {...props({ salas: [] })} />);

    expect(screen.queryByTitle("Compartilhar Lista")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("abre com a sala ativa marcada quando ela pertence ao usuário", () => {
    render(<DialogoDeCompartilhamento {...props()} />);
    abrirDialogo();

    expect(screen.getByRole("radio", { name: /mercado/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: /contas/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(
      screen.getByDisplayValue(gerarLinkDeConvite(MERCADO.idDaSala)),
    ).toBeInTheDocument();
  });

  it("sala ativa que não é do dono cai na primeira sala dele", () => {
    render(
      <DialogoDeCompartilhamento
        {...props({ roomId: "ZZZZ-ZZZZ", salas: [CONTAS, DOCUMENTOS] })}
      />,
    );
    abrirDialogo();

    expect(screen.getByRole("radio", { name: /contas/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(
      screen.getByDisplayValue(gerarLinkDeConvite(CONTAS.idDaSala)),
    ).toBeInTheDocument();
    expect(
      screen.queryByDisplayValue(gerarLinkDeConvite("ZZZZ-ZZZZ")),
    ).not.toBeInTheDocument();
  });

  it("trocar a sala atualiza o link e o código do convite", () => {
    render(<DialogoDeCompartilhamento {...props()} />);
    abrirDialogo();

    fireEvent.click(screen.getByRole("radio", { name: /contas/ }));

    expect(screen.getByRole("radio", { name: /contas/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(
      screen.getByDisplayValue(gerarLinkDeConvite(CONTAS.idDaSala)),
    ).toBeInTheDocument();
    expect(
      screen.queryByDisplayValue(gerarLinkDeConvite(MERCADO.idDaSala)),
    ).not.toBeInTheDocument();
  });

  it("as salas listadas são só as recebidas (as do dono)", () => {
    render(
      <DialogoDeCompartilhamento
        {...props({ salas: [DOCUMENTOS] })}
      />,
    );
    abrirDialogo();

    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByRole("radio", { name: /documentos/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /mercado/ })).not.toBeInTheDocument();
  });
});

describe("DialogoDeCompartilhamento — cópia", () => {
  it("copiar o link usa a sala escolhida", async () => {
    render(<DialogoDeCompartilhamento {...props()} />);
    abrirDialogo();

    fireEvent.click(screen.getByRole("radio", { name: /contas/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Copiar link de convite" }),
    );

    await waitFor(() =>
      expect(mockEscreverNaAreaDeTransferencia).toHaveBeenCalledWith(
        gerarLinkDeConvite(CONTAS.idDaSala),
      ),
    );
    expect(mockShowToast).toHaveBeenCalledWith(
      "✓ Copiado — Link de convite copiado",
      "sucesso",
      2000,
    );
  });

  it("copiar o código usa o código da sala escolhida", async () => {
    render(<DialogoDeCompartilhamento {...props()} />);
    abrirDialogo();

    fireEvent.click(screen.getByRole("radio", { name: /contas/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Copiar código da sala" }),
    );

    await waitFor(() =>
      expect(mockEscreverNaAreaDeTransferencia).toHaveBeenCalledWith(
        CONTAS.idDaSala,
      ),
    );
    expect(mockShowToast).toHaveBeenCalledWith(
      "✓ Copiado — Código da sala copiado",
      "sucesso",
      2000,
    );
  });

  it("falha da cópia registra a degradação e avisa em PT-BR", async () => {
    const causa = new Error("permissão negada");
    mockEscreverNaAreaDeTransferencia.mockRejectedValueOnce(causa);

    render(<DialogoDeCompartilhamento {...props()} />);
    abrirDialogo();

    fireEvent.click(
      screen.getByRole("button", { name: "Copiar link de convite" }),
    );

    await waitFor(() =>
      expect(mockDegradar).toHaveBeenCalledWith(
        expect.objectContaining({
          modulo: "DialogoDeCompartilhamento",
          causa,
        }),
      ),
    );
    expect(mockShowToast).toHaveBeenCalledWith(
      "Erro - Não foi possível copiar",
      "erro",
      2000,
    );
  });
});

describe("DialogoDeCompartilhamento — WhatsApp", () => {
  it("envia o link da sala escolhida, nunca o das outras", () => {
    const abrirJanela = vi
      .spyOn(window, "open")
      .mockImplementation(() => null);

    render(<DialogoDeCompartilhamento {...props()} />);
    abrirDialogo();

    fireEvent.click(screen.getByRole("radio", { name: /contas/ }));
    fireEvent.click(screen.getByRole("button", { name: "WhatsApp" }));

    const textoEsperado = encodeURIComponent(
      `Acesse minha lista de compras compartilhada:\n${gerarLinkDeConvite(
        CONTAS.idDaSala,
      )}`,
    );
    expect(abrirJanela).toHaveBeenCalledWith(
      `https://wa.me/?text=${textoEsperado}`,
      "_blank",
    );
    expect(mockShowToast).toHaveBeenCalledWith(
      "✓ Redirecionando — Abrindo WhatsApp...",
      "informacao",
      1500,
    );
  });
});
