import { useState } from "react";
import { Zap } from "lucide-react";
import { useShoppingList } from "../../hooks/useShoppingList";
import { useFeedbackToast } from "../../hooks/useFeedbackToast";

interface RoomManagerProps {
  onJoined: (listId: string) => void;
}

export default function RoomManager({ onJoined }: RoomManagerProps) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { showToast } = useFeedbackToast();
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
        <div className="text-center mb-8 flex flex-col items-center">
          <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-[hsl(150_90%_42%)] text-[hsl(220_30%_6%)] shadow-[0_10px_30px_-10px_hsl(150_95%_50%/0.6)] ring-1 ring-primary/40">
            <Zap className="h-7 w-7" strokeWidth={2.5} />
          </div>
          <h1 className="text-3xl font-extrabold text-foreground tracking-tight">
            Vapo<span className="text-primary">List</span>
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Crie uma lista ou entre com um código compartilhado
          </p>
        </div>

        {isInitializing && (
          <div className="mb-6 p-4 rounded-xl border border-primary/30 bg-primary/5 text-foreground text-sm">
            <strong className="text-primary">Inicializando…</strong> Conectando ao
            servidor. Aguarde um momento.
          </div>
        )}

        <div className="bg-card rounded-2xl border border-border shadow-[0_8px_30px_-8px_rgba(0,0,0,0.5)] p-6 space-y-6">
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
              className="w-full py-3 rounded-xl bg-gradient-to-br from-primary to-[hsl(150_90%_44%)] text-[hsl(220_30%_6%)] font-semibold hover:brightness-110 active:scale-[0.99] disabled:opacity-50 transition-all shadow-[0_8px_20px_-8px_hsl(150_95%_50%/0.55)] ring-1 ring-primary/40"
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
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-3 text-muted-foreground tracking-widest">ou</span>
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
                className="flex-1 px-3 py-2.5 rounded-xl border border-border bg-background text-foreground tracking-widest uppercase font-mono text-sm focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/30 transition-all"
                disabled={busy || isInitializing}
              />
              <button
                type="button"
                onClick={handleJoin}
                disabled={busy || isInitializing}
                className="px-4 py-2.5 rounded-xl border border-primary/50 text-primary font-semibold hover:bg-primary/10 disabled:opacity-50 transition-colors"
              >
                Entrar
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-sm">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
