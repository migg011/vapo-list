import { useState } from "react";
import { useShoppingList } from "../../hooks/useShoppingList";
import { useToast } from "../../hooks/useToast";

interface RoomManagerProps {
  onJoined: (listId: string) => void;
}

export default function RoomManager({ onJoined }: RoomManagerProps) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { showToast } = useToast();
  const { createRoom, joinRoom, isMigrating, isInitializing } = useShoppingList(
    {
      onError: (error: string) => {
        setError(error);
      },
      onSuccess: (message: string) => {
        showToast(message);
      },
    },
  );

  const handleCreate = async () => {
    // Aguarda Firebase estar pronto antes de criar sala
    if (isInitializing) {
      setError("Aguarde a inicialização do Firebase...");
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const listId = await createRoom();
      showToast(`✓ Lista criada: ${listId}`);
      onJoined(listId);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Erro ao criar lista";
      setError(`❌ ${message}`);
      console.error(err);
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    // Aguarda Firebase estar pronto antes de entrar na sala
    if (isInitializing) {
      setError("Aguarde a inicialização do Firebase...");
      return;
    }

    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError("Digite o código da lista");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const listId = await joinRoom(trimmed);
      showToast(`✓ Conectado à lista ${listId}`);
      onJoined(listId);
    } catch (err) {
      // Parse diferentes tipos de erro
      let message = "Erro desconhecido";
      if (err instanceof Error) {
        if (
          err.message.includes("not found") ||
          err.message.includes("não encontrada")
        ) {
          message = "ID da sala inválido ou já foi deletada";
        } else if (
          err.message.includes("permission") ||
          err.message.includes("permiss")
        ) {
          message = "Sem permissão para acessar essa sala";
        } else if (err.message.includes("timeout")) {
          message = "Tempo limite excedido. Verifique sua conexão";
        } else {
          message = err.message;
        }
      }
      setError(`❌ ${message}`);
      console.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-foreground">
            Lista de Compras 🛒
          </h1>
          <p className="text-muted-foreground mt-2">
            Crie uma lista ou entre com um código compartilhado
          </p>
        </div>

        {isInitializing && (
          <div className="mb-6 p-4 rounded-lg border border-blue-300 bg-blue-50 text-blue-900 text-sm">
            <strong>⏳ Inicializando...</strong> Conectando ao Firebase. Aguarde
            um momento.
          </div>
        )}

        <div className="bg-card rounded-xl border shadow-sm p-6 space-y-6">
          <div>
            <h2 className="font-semibold text-foreground mb-3">
              Criar nova lista
            </h2>
            <p className="text-sm text-muted-foreground mb-3">
              Seus dados atuais (itens, histórico, base) serão migrados para a
              nova lista.
            </p>
            <button
              type="button"
              onClick={handleCreate}
              disabled={busy || isInitializing}
              className="w-full py-3 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700 disabled:opacity-50 transition-colors"
            >
              {busy
                ? "Criando..."
                : isInitializing
                  ? "Carregando..."
                  : "Criar lista"}
            </button>
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">ou</span>
            </div>
          </div>

          <div>
            <h2 className="font-semibold text-foreground mb-3">
              Entrar em lista existente
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === "Enter" && handleJoin()}
                placeholder="Código (ex: MIGG-AB12)"
                maxLength={9}
                className="flex-1 px-3 py-2 rounded-lg border bg-background text-foreground tracking-widest uppercase focus:outline-none focus:ring-2 focus:ring-green-600"
                disabled={busy || isInitializing}
              />
              <button
                type="button"
                onClick={handleJoin}
                disabled={busy || isInitializing}
                className="px-4 py-2 rounded-lg border border-green-600 text-green-700 font-medium hover:bg-green-50 disabled:opacity-50 transition-colors"
              >
                Entrar
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
