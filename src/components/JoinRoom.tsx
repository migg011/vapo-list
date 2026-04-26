import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useShoppingList } from "@/hooks/useShoppingList";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, Loader2, CheckCircle2 } from "lucide-react";

/**
 * JoinRoom.tsx
 * 
 * Componente lógico para processar links de compartilhamento (ex: /join/ABCD-EFGH).
 * 
 * Fluxo:
 * 1. Extrai ID da URL
 * 2. Chama joinRoom() do hook
 * 3. Se sucesso → redireciona para /
 * 4. Se erro → exibe mensagem
 * 
 * Design: Minimalista, focado em UX
 */
export function JoinRoom() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const list = useShoppingList();

  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    if (!id) {
      setStatus("error");
      setErrorMessage("ID de sala não fornecido");
      return;
    }

    const attemptJoin = async () => {
      try {
        setStatus("loading");
        await list.joinRoom(id);
        setStatus("success");

        // Redireciona para home após 1.5s
        setTimeout(() => {
          navigate("/");
        }, 1500);
      } catch (err) {
        setStatus("error");
        const message = err instanceof Error ? err.message : "Erro desconhecido";
        setErrorMessage(message);
      }
    };

    attemptJoin();
  }, [id, list, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Entrar em Lista Compartilhada</CardTitle>
          <CardDescription>Aguarde enquanto conectamos você à sala...</CardDescription>
        </CardHeader>

        <CardContent>
          {status === "loading" && (
            <div className="flex flex-col items-center gap-4 py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground text-center">
                Conectando à lista: <strong>{id}</strong>
              </p>
            </div>
          )}

          {status === "success" && (
            <div className="flex flex-col items-center gap-4 py-8">
              <CheckCircle2 className="h-8 w-8 text-green-500" />
              <p className="text-sm text-center text-muted-foreground">
                ✓ Conectado com sucesso! Redirecionando...
              </p>
            </div>
          )}

          {status === "error" && (
            <div className="flex flex-col gap-4">
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>

              <div className="bg-muted p-4 rounded-lg">
                <p className="text-xs text-muted-foreground mb-3">
                  Dicas para resolver:
                </p>
                <ul className="text-xs space-y-1 text-muted-foreground list-disc list-inside">
                  <li>Verifique o código da sala (ex: ABCD-EFGH)</li>
                  <li>Certifique-se de que a sala ainda está ativa</li>
                  <li>Tente copiar o link novamente e acessar</li>
                </ul>
              </div>

              <button
                onClick={() => navigate("/")}
                className="w-full px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors text-sm font-medium"
              >
                Voltar para Home
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default JoinRoom;
