import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AlertCircle, Loader2, CheckCircle2, Home } from "lucide-react";
import { useListaDeCompras } from "@/ganchos/nucleo/useListaDeCompras";
import { useAutenticacao } from "@/biblioteca/useAutenticacao";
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
 * Processa convites de link (ex: /join/ABCD-EFGH) SEM latência artificial:
 *
 * 1. Portões determinísticos (promessas reais, sem setTimeout/setInterval):
 *    - Firebase Auth resolvido (authLoading === false)
 *    - Sessão hidratada do localStorage (estaInicializando === false)
 *    O efeito re-executa quando esses sinais mudam — o join dispara no
 *    instante exato em que ambos ficam prontos.
 * 2. Extrai ID da URL, valida formato
 * 3. entrarNaSala() só resolve após o Firestore confirmar o participante
 * 4. Navegação imediata após a confirmação — sem espera de 1.5s
 *
 * Race conditions são tratadas por condições determinísticas:
 * - AbortController cancela o fluxo ao desmontar / ao reiniciar
 * - Re-validação da sala pós-escrita do participante (no hook)
 */
export function JoinRoomPage() {
  const { id: roomIdParam } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const list = useListaDeCompras();
  const { loading: authLoading } = useAutenticacao();

  const [state, setState] = useState<JoinState>("firebase_loading");
  const [error, setError] = useState<JoinError | null>(null);

  // Ref para cancelar operações ao desmontar
  const abortControllerRef = useRef<AbortController | null>(null);
  // Ref estável para o objeto list — evita recriar runJoin a cada render
  const listRef = useRef(list);
  listRef.current = list;

  /**
   * Valida o formato do ID
   * IDs válidos: "ABCD-EFGH" (4 chars, hífen, 4 chars)
   */
  const validateRoomId = (id: string): boolean => {
    const roomIdRegex = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;
    return roomIdRegex.test(id.trim().toUpperCase());
  };

  /**
   * Detecta erros de rede/offline do SDK Firestore (código "unavailable"
   * ou mensagens de offline/network).
   */
  const isNetworkError = (err: Error): boolean => {
    const code = (err as { code?: string }).code;
    return (
      code === "unavailable" ||
      /offline|network|unavailable|failed to fetch/i.test(err.message)
    );
  };

  /**
   * Executa a entrada na sala. Retorna apenas quando o Firestore confirmar
   * o participante (promessa real) — a navegação acontece aqui, sem timers.
   */
  const runJoin = useCallback(async (id: string) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setState("loading");
      setError(null);

      // Valida parâmetro da URL
      if (!id) {
        throw {
          code: "invalid_id",
          message: "ID de sala não fornecido",
          details: "A URL deve conter um ID válido de sala",
        } as JoinError;
      }

      const trimmedId = id.trim().toUpperCase();

      // Valida formato
      if (!validateRoomId(trimmedId)) {
        throw {
          code: "invalid_id",
          message: "Formato de ID inválido",
          details: `"${id}" não é um ID válido. Use o formato: ABCD-EFGH`,
        } as JoinError;
      }

      // Já conectado a essa sala (ex.: recarga após a confirmação)
      // → navega imediatamente, sem re-escrever o participante.
      if (listRef.current.idDaSala === trimmedId) {
        setState("success");
        navigate("/", { replace: true });
        return;
      }

      // Confirmação do participante: entrarNaSala só resolve após a gravação
      // ser confirmada pelo servidor (e a sala re-validada).
      await listRef.current.entrarNaSala(trimmedId);
      if (controller.signal.aborted) return;

      // Sucesso → navega imediatamente (zero latência artificial)
      setState("success");
      toast({
        title: "✓ Sala Encontrada",
        description: "Conectando à sala...",
        duration: 2000,
      });
      navigate("/", { replace: true });
    } catch (err) {
      // Ignora se foi cancelado (desmonte)
      if (controller.signal.aborted) return;

      // Processa erro
      if (err instanceof Error) {
        // Erro de rede
        if (isNetworkError(err)) {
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
        // Sala não encontrada (inglês do SDK ou português do hook)
        else if (err.message.includes("not found") || err.message.includes("não encontrada") || err.message.includes("não existe")) {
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
  }, [navigate, toast]);

  /**
   * Portões determinísticos — SEM polling e SEM setTimeout:
   * o efeito re-executa quando authLoading/estaInicializando mudam, então o
   * join dispara no instante exato em que ambos os sinais ficam prontos.
   */
  useEffect(() => {
    if (authLoading || list.estaInicializando) {
      setState("firebase_loading");
      return;
    }
    runJoin(roomIdParam ?? "");

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [authLoading, list.estaInicializando, roomIdParam, runJoin]);

  /**
   * Tenta novamente
   */
  const handleRetry = () => {
    setError(null);
    runJoin(roomIdParam ?? "");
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
