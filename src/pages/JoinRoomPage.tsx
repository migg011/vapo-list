import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AlertCircle, Loader2, CheckCircle2, Home } from "lucide-react";
import { useShoppingList } from "@/hooks/useShoppingList";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/use-toast";

/**
 * Estados possíveis da página de convite
 */
type JoinState = "firebase_loading" | "loading" | "success" | "error" | "idle";

/**
 * Estrutura de erro com detalhes
 */
interface JoinError {
  code: "invalid_id" | "room_not_found" | "network_error" | "unknown" | "firebase_not_ready";
  message: string;
  details?: string;
}

/**
 * Página JoinRoomPage
 *
 * Processa convites de link (ex: /join/ABCD-EFGH):
 * 1. Aguarda Firebase estar pronto (firebaseReady = true, isInitializing = false)
 * 2. Extrai ID da URL
 * 3. Valida formato do ID
 * 4. Verifica se sala existe no Firestore
 * 5. Conecta usuário à sala
 * 6. Redireciona para home
 *
 * Gerencia:
 * - Loading states elegantes (Firebase + Sala)
 * - Mensagens de erro específicas
 * - Previne race conditions (AbortController)
 * - Cleanup ao desmontar
 * - Acessibilidade total
 *
 * Uso automático via React Router:
 * ```tsx
 * <Route path="/join/:id" element={<JoinRoomPage />} />
 * ```
 */
export function JoinRoomPage() {
  const { id: roomIdParam } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const list = useShoppingList();

  const [state, setState] = useState<JoinState>("firebase_loading");
  const [error, setError] = useState<JoinError | null>(null);

  // Ref para cancelar operações ao desmontar
  const abortControllerRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>();

  /**
   * Valida o formato do ID
   * IDs válidos: "ABCD-EFGH" (4 chars, hífen, 4 chars)
   */
  const validateRoomId = (id: string): boolean => {
    const roomIdRegex = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;
    return roomIdRegex.test(id.trim().toUpperCase());
  };

  /**
   * Processa a entrada na sala
   * ⚠️ Deve ser chamado APENAS quando Firebase está pronto (isInitializing = false)
   */
  const processJoinRoom = useCallback(async () => {
    // Cria abort controller para cancelar se componente desmontar
    abortControllerRef.current = new AbortController();

    try {
      setState("loading");
      setError(null);

      // Valida parâmetro da URL
      if (!roomIdParam) {
        throw {
          code: "invalid_id",
          message: "ID de sala não fornecido",
          details: "A URL deve conter um ID válido de sala",
        } as JoinError;
      }

      const trimmedId = roomIdParam.trim().toUpperCase();

      // Valida formato
      if (!validateRoomId(trimmedId)) {
        throw {
          code: "invalid_id",
          message: "Formato de ID inválido",
          details: `"${roomIdParam}" não é um ID válido. Use o formato: ABCD-EFGH`,
        } as JoinError;
      }

      // Se já estava conectado a essa sala, apenas redireciona
      if (list.sharedListId === trimmedId) {
        setState("success");
        timeoutRef.current = setTimeout(() => {
          navigate("/");
        }, 1000);
        return;
      }

      // Tenta entrar na sala
      // O hook useShoppingList já faz a validação no Firestore
      await list.joinRoom(trimmedId);

      // Sucesso
      setState("success");
      toast({
        title: "✓ Sala Encontrada",
        description: "Conectando à sala...",
        duration: 2000,
      });

      // Redireciona após um delay curto (permite feedback visual)
      timeoutRef.current = setTimeout(() => {
        navigate("/");
      }, 1500);
    } catch (err) {
      // Ignora se foi cancelado (desmonte)
      if (abortControllerRef.current?.signal.aborted) {
        return;
      }

      // Processa erro
      if (err instanceof Error) {
        // Erro de rede
        if (err.message.includes("network") || err.message.includes("Failed to fetch")) {
          setError({
            code: "network_error",
            message: "Erro de conexão",
            details: "Verifique sua conexão com a internet e tente novamente",
          });
          setState("error");
          toast({
            title: "Erro de conexão",
            description: "Verifique sua conexão com a internet e tente novamente",
            variant: "destructive",
            duration: 4000,
          });
          return;
        }
        // Sala não encontrada
        else if (err.message.includes("not found")) {
          setError({
            code: "room_not_found",
            message: "Sala não encontrada",
            details: "Esta sala não existe ou foi deletada",
          });
          setState("error");
          toast({
            title: "Sala não encontrada",
            description: "Esta sala não existe ou foi deletada",
            variant: "destructive",
            duration: 4000,
          });
          navigate("/");
          return;
        }
        // Outros erros — nunca expor mensagens internas do Firebase
        else {
          setError({
            code: "unknown",
            message: "Erro ao conectar",
            details: "Tente novamente mais tarde.",
          });
          setState("error");
          toast({
            title: "Erro ao conectar",
            description: "Tente novamente mais tarde.",
            variant: "destructive",
            duration: 4000,
          });
          return;
        }
      } else if (typeof err === "object" && err !== null && "code" in err) {
        const errorData = err as JoinError;
        setError(errorData);
        setState("error");
        
        // Handle known error codes from our own throws
        if (errorData.code === "invalid_id") {
          toast({
            title: errorData.message,
            description: errorData.details,
            variant: "destructive",
            duration: 4000,
          });
          return;
        }
        // For any other error code, show generic toast
        toast({
          title: errorData.message ?? "Erro desconhecido",
          description: errorData.details,
          variant: "destructive",
          duration: 4000,
        });
        return;
      } else {
        setError({
          code: "unknown",
          message: "Erro desconhecido",
          details: "Ocorreu um erro ao processar seu convite",
        });
        setState("error");
        toast({
          title: "Erro desconhecido",
          description: "Ocorreu um erro ao processar seu convite",
          variant: "destructive",
          duration: 4000,
        });
        return;
      }
    }
  }, [roomIdParam, navigate, list, toast]);

  /**
   * NOVO: Aguarda Firebase estar pronto ANTES de tentar entrar na sala
   */
  useEffect(() => {
    let isMounted = true;

    const waitForFirebaseAndJoin = async () => {
      // Se Firebase ainda está inicializando, aguarde
      if (list.isInitializing) {
        // Aguarde um pouco e verifique novamente
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (isMounted) {
          // Renderizar novamente para verificar o novo estado
          setState("firebase_loading");
        }
        return;
      }

      // Firebase está pronto, pode prosseguir com o join
      if (isMounted) {
        await processJoinRoom();
      }
    };

    // Se Firebase não está inicializando, já pode processar
    if (!list.isInitializing) {
      processJoinRoom();
    } else {
      // Caso contrário, aguarde Firebase ficar pronto
      const interval = setInterval(() => {
        if (!list.isInitializing && isMounted) {
          clearInterval(interval);
          processJoinRoom();
        }
      }, 100);

      return () => {
        clearInterval(interval);
      };
    }

    // Cleanup ao desmontar
    return () => {
      isMounted = false;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [roomIdParam, list.isInitializing, processJoinRoom]);

  /**
   * Tenta novamente
   */
  const handleRetry = () => {
    setError(null);
    processJoinRoom();
  };

  /**
   * Vai para home
   */
  const handleGoHome = () => {
    navigate("/");
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-background to-muted/20">
      <Card className="w-full max-w-md shadow-lg">
        {/* FIREBASE LOADING STATE - Aguardando inicialização do Firebase */}
        {state === "firebase_loading" && (
          <>
            <CardHeader className="text-center">
              <CardTitle>Preparando Conexão</CardTitle>
              <CardDescription>
                Inicializando Firebase...
              </CardDescription>
            </CardHeader>

            <CardContent className="flex flex-col items-center gap-6 py-8">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <div className="text-center space-y-2">
                <p className="text-sm font-medium">Conectando ao banco de dados</p>
                <p className="text-xs text-muted-foreground">
                  Isso pode levar alguns segundos...
                </p>
              </div>
              <div className="w-full bg-muted rounded-full h-1 overflow-hidden">
                <div className="bg-primary h-full animate-pulse" />
              </div>
            </CardContent>
          </>
        )}

        {/* LOADING STATE - Processando convite */}
        {state === "loading" && (
          <>
            <CardHeader className="text-center">
              <CardTitle>Conectando à Sala</CardTitle>
              <CardDescription>
                Processando seu convite...
              </CardDescription>
            </CardHeader>

            <CardContent className="flex flex-col items-center gap-6 py-8">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <div className="text-center space-y-2">
                <p className="text-sm font-medium">Validando sala</p>
                <p className="text-xs text-muted-foreground">
                  {roomIdParam ? `ID: ${roomIdParam.toUpperCase()}` : "Carregando..."}
                </p>
              </div>
              <div className="w-full bg-muted rounded-full h-1 overflow-hidden">
                <div className="bg-primary h-full animate-pulse" />
              </div>
            </CardContent>
          </>
        )}

        {/* SUCCESS STATE */}
        {state === "success" && (
          <>
            <CardHeader className="text-center">
              <CardTitle className="text-green-600">Sala Encontrada</CardTitle>
              <CardDescription>
                Bem-vindo à sua lista compartilhada!
              </CardDescription>
            </CardHeader>

            <CardContent className="flex flex-col items-center gap-4 py-8">
              <CheckCircle2 className="h-12 w-12 text-green-500" />
              <div className="text-center space-y-2">
                <p className="text-sm font-medium">Conectado com sucesso</p>
                <Badge variant="secondary" className="font-mono">
                  {roomIdParam?.toUpperCase()}
                </Badge>
              </div>
              <p className="text-xs text-center text-muted-foreground">
                Redirecionando para a lista...
              </p>
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </CardContent>
          </>
        )}

        {/* ERROR STATE */}
        {state === "error" && error && (
          <>
            <CardHeader className="text-center">
              <CardTitle className="text-red-600">Erro ao Conectar</CardTitle>
              <CardDescription>
                Não foi possível acessar a sala
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 py-6">
              {/* Error Alert */}
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <p className="font-medium">{error.message}</p>
                  {error.details && (
                    <p className="text-xs mt-1">{error.details}</p>
                  )}
                </AlertDescription>
              </Alert>

              {/* Troubleshooting Tips */}
              <div className="bg-muted p-4 rounded-lg space-y-2">
                <p className="text-sm font-medium">Dicas para resolver:</p>
                <ul className="text-xs space-y-1 text-muted-foreground list-disc list-inside">
                  {error.code === "invalid_id" && (
                    <>
                      <li>Verifique se o código está correto (ex: ABCD-EFGH)</li>
                      <li>Copie o link direto do criador da sala</li>
                    </>
                  )}
                  {error.code === "room_not_found" && (
                    <>
                      <li>A sala pode ter sido deletada</li>
                      <li>Solicite um novo link ao criador</li>
                    </>
                  )}
                  {error.code === "network_error" && (
                    <>
                      <li>Verifique sua conexão com a internet</li>
                      <li>Tente novamente em alguns segundos</li>
                    </>
                  )}
                  {error.code === "firebase_not_ready" && (
                    <>
                      <li>O Firebase não conseguiu inicializar</li>
                      <li>Verifique se as variáveis de ambiente estão configuradas</li>
                      <li>Tente recarregar a página</li>
                    </>
                  )}
                  {error.code === "unknown" && (
                    <>
                      <li>Tente recarregar a página</li>
                      <li>Contate o suporte se o problema persistir</li>
                    </>
                  )}
                </ul>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={handleGoHome}
                  className="gap-2"
                >
                  <Home className="h-4 w-4" />
                  Home
                </Button>
                <Button
                  onClick={handleRetry}
                  className="gap-2"
                >
                  Tentar Novamente
                </Button>
              </div>
            </CardContent>
          </>
        )}

        {/* IDLE STATE (fallback) */}
        {state === "idle" && (
          <>
            <CardHeader className="text-center">
              <CardTitle>Convite de Sala</CardTitle>
              <CardDescription>
                Clique abaixo para entrar na sala
              </CardDescription>
            </CardHeader>

            <CardContent className="flex flex-col gap-4 py-6">
              <Button onClick={handleRetry} className="w-full">
                Entrar na Sala
              </Button>
              <Button
                variant="outline"
                onClick={handleGoHome}
                className="w-full"
              >
                Voltar para Home
              </Button>
            </CardContent>
          </>
        )}

        {/* Footer Info */}
        <div className="px-6 pb-4 text-center text-xs text-muted-foreground border-t pt-4">
          <p>
            Você está entrando em uma lista compartilhada.
          </p>
          <p className="mt-1">
            Qualquer alteração será sincronizada em tempo real.
          </p>
        </div>
      </Card>
    </div>
  );
}

export default JoinRoomPage;
