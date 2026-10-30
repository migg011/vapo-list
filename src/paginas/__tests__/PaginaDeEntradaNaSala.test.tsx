import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import { PaginaDeEntradaNaSala } from "../PaginaDeEntradaNaSala";
import { armazenamento } from "@/utilitarios/armazenamento";

/* ────────────────────────── Mocks ────────────────────────── */

const mockNavigate = vi.hoisted(() => vi.fn());
const mockToast = vi.hoisted(() => vi.fn());
const mockJoinRoom = vi.hoisted(() => vi.fn());
const mockUseAuth = vi.hoisted(() => vi.fn());
const mockUseShoppingList = vi.hoisted(() => vi.fn());

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: "ABCD-EFGH" }),
  useNavigate: () => mockNavigate,
}));

vi.mock("@/contextos/ContextoDeAvisoSuperior", () => ({
  useAvisoSuperior: () => ({ showToast: mockToast }),
}));

vi.mock("@/biblioteca/useAutenticacao", () => ({
  useAutenticacao: () => mockUseAuth(),
}));

vi.mock("@/ganchos/nucleo/useListaDeCompras", () => ({
  useListaDeCompras: () => mockUseShoppingList(),
}));

/* ────────────────────────── Helpers ──────────────────────── */

function listValue(overrides: Partial<ReturnType<typeof mockUseShoppingList>> = {}) {
  return {
    estaInicializando: false,
    idDaSala: null,
    entrarNaSala: mockJoinRoom,
    ...overrides,
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAuth.mockReturnValue({ loading: false, uid: "user-1", user: null, isAuthenticated: false });
  mockUseShoppingList.mockReturnValue(listValue());
  mockJoinRoom.mockResolvedValue("ABCD-EFGH");
});

afterEach(() => {
  vi.useRealTimers();
});

/* ────────────────────────── Tests ────────────────────────── */

describe("PaginaDeEntradaNaSala — fluxo determinístico sem timers", () => {
  it("espera auth + hidratação via sinais reais (ZERO timers) e dispara o join quando ambos ficam prontos", async () => {
    vi.useFakeTimers();

    // Auth ainda não resolveu (signInAnonymously pendente) + sessão hidratando
    mockUseAuth.mockReturnValue({ loading: true, uid: null, user: null, isAuthenticated: false });
    mockUseShoppingList.mockReturnValue(listValue({ estaInicializando: true }));

    const { rerender } = render(<PaginaDeEntradaNaSala />);
    expect(screen.getByText("Preparando Conexão")).toBeInTheDocument();
    expect(mockJoinRoom).not.toHaveBeenCalled();
    // Nenhum setTimeout/setInterval de polling foi agendado
    expect(vi.getTimerCount()).toBe(0);

    // Auth resolveu, mas a hidratação da sessão ainda não
    mockUseAuth.mockReturnValue({ loading: false, uid: "user-1", user: null, isAuthenticated: false });
    rerender(<PaginaDeEntradaNaSala />);
    expect(mockJoinRoom).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    // Hidratação concluiu → join dispara imediatamente, sem espera cega
    mockUseShoppingList.mockReturnValue(listValue({ estaInicializando: false }));
    rerender(<PaginaDeEntradaNaSala />);
    await act(async () => {});

    expect(mockJoinRoom).toHaveBeenCalledTimes(1);
    expect(mockJoinRoom).toHaveBeenCalledWith("ABCD-EFGH");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("navega imediatamente após a confirmação do participante — sem a espera de 1.5s", async () => {
    render(<PaginaDeEntradaNaSala />);

    await waitFor(() => expect(mockJoinRoom).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true }));
    // Prova de ausência de latência artificial: o join foi o único gate da navegação
    expect(mockJoinRoom).toHaveBeenCalledTimes(1);
  });

  it("recarga após a confirmação (já conectado): navega direto, sem re-escrever participante", async () => {
    vi.useFakeTimers();

    // idDaSala já persistido e idêntico ao da URL
    mockUseShoppingList.mockReturnValue(listValue({ idDaSala: "ABCD-EFGH" }));

    render(<PaginaDeEntradaNaSala />);
    await act(async () => {});

    expect(mockJoinRoom).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("re-renders intermediários não duplicam o join (uma única execução)", async () => {
    mockUseShoppingList.mockReturnValue(listValue());
    mockUseAuth.mockReturnValue({ loading: false, uid: "user-1", user: null, isAuthenticated: false });

    const { rerender } = render(<PaginaDeEntradaNaSala />);
    // Re-render com estados intermediarios (objeto list recriado etc.)
    rerender(<PaginaDeEntradaNaSala />);
    rerender(<PaginaDeEntradaNaSala />);
    await act(async () => {});

    expect(mockJoinRoom).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true });
  });

  it("sala inexistente → erro de 'Sala não encontrada' e volta para home", async () => {
    mockJoinRoom.mockRejectedValue(new Error("Lista não encontrada"));

    render(<PaginaDeEntradaNaSala />);

    await waitFor(() =>
      expect(screen.getByText("Sala não encontrada")).toBeInTheDocument(),
    );
    expect(mockNavigate).toHaveBeenCalledWith("/");
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
  });

  it("erro de rede/offline → estado de erro específico, sem navegar", async () => {
    mockJoinRoom.mockRejectedValue(
      Object.assign(new Error("Failed to get document because the client is offline."), { code: "unavailable" }),
    );

    render(<PaginaDeEntradaNaSala />);

    await waitFor(() =>
      expect(screen.getByText("Erro de conexão")).toBeInTheDocument(),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("falha de permissão na gravação do participante → erro genérico, sem sessão", async () => {
    mockJoinRoom.mockRejectedValue(new Error("Missing or insufficient permissions"));

    render(<PaginaDeEntradaNaSala />);

    await waitFor(() =>
      expect(screen.getByText("Erro ao conectar")).toBeInTheDocument(),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(armazenamento.lerTexto("sharedListId")).toBeNull();
  });

  it("retry após erro re-executa o join (participante confirmado agora → navega)", async () => {
    mockJoinRoom
      .mockRejectedValueOnce(new Error("Lista não encontrada"))
      .mockResolvedValueOnce("ABCD-EFGH");

    render(<PaginaDeEntradaNaSala />);

    await waitFor(() =>
      expect(screen.getByText("Sala não encontrada")).toBeInTheDocument(),
    );

    await act(async () => {
      screen.getByRole("button", { name: "Tentar Novamente" }).click();
    });

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true }));
    expect(mockJoinRoom).toHaveBeenCalledTimes(2);
  });
});
