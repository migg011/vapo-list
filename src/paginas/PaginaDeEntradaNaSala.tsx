import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AlertCircle, Loader2, CheckCircle2, Home } from "lucide-react";
import { useListaDeCompras } from "@/ganchos/nucleo/useListaDeCompras";
import { useAutenticacao } from "@/biblioteca/useAutenticacao";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/componentes/ui/card";
import { Alert, AlertDescription } from "@/componentes/ui/alert";
import { Button } from "@/componentes/ui/button";
import { Badge } from "@/componentes/ui/badge";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { ErroDeAcessoRemovido } from "@/servicos/erros/erros";
import {
  ehCodigoDeSalaValido,
  normalizarCodigoDeSala,
} from "@/servicos/salas/codigoDaSala";

/**
 * Estados possíveis da página de convite
 */
type EstadoDeEntradaNaSala = "carregandoFirebase" | "carregando" | "sucesso" | "erro" | "ocioso";

/**
 * Estrutura de erro com detalhes
 */
interface ErroDeEntradaNaSala {
  code: "invalid_id" | "room_not_found" | "network_error" | "unknown" | "firebase_not_ready" | "acesso_removido";
  message: string;
  details?: string;
}

/**
 * Página PaginaDeEntradaNaSala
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
export function PaginaDeEntradaNaSala() {
  const { id: roomIdParam } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useAvisoSuperior();
  const list = useListaDeCompras();
  const { loading: authLoading } = useAutenticacao();

  const [state, setState] = useState<EstadoDeEntradaNaSala>("carregandoFirebase");
  const [error, setError] = useState<ErroDeEntradaNaSala | null>(null);

  // Ref para cancelar operações ao desmontar
  const abortControllerRef = useRef<AbortController | null>(null);
  // Referencia estavel do objeto list: evita recriar runJoin a cada render
  const listRef = useRef(list);
  listRef.current = list;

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
      setState("carregando");
      setError(null);

      // Valida parâmetro da URL
      if (!id) {
        throw {
          code: "invalid_id",
          message: "ID de sala não fornecido",
          details: "A URL deve conter um ID válido de sala",
        } as ErroDeEntradaNaSala;
      }

      const trimmedId = normalizarCodigoDeSala(id);

      // Valida formato (contrato único do §9, o mesmo do hook de sala)
      if (!ehCodigoDeSalaValido(trimmedId)) {
        throw {
          code: "invalid_id",
          message: "Formato de ID inválido",
          details: `"${id}" não é um ID válido. Use o formato: ABCD-EFGH`,
        } as ErroDeEntradaNaSala;
      }

      // Já conectado a essa sala (ex.: recarga após a confirmação)
      // → navega imediatamente, sem re-escrever o participante.
      if (listRef.current.idDaSala === trimmedId) {
        setState("sucesso");
        navigate("/", { replace: true });
        return;
      }

      // Confirmação do participante: entrarNaSala só resolve após a gravação
      // ser confirmada pelo servidor (e a sala re-validada).
      await listRef.current.entrarNaSala(trimmedId);
      if (controller.signal.aborted) return;

      // Sucesso → navega imediatamente (zero latência artificial)
      setState("sucesso");
      showToast("✓ Sala Encontrada — Conectando à sala...", "informacao", 2000);
      navigate("/", { replace: true });
    } catch (err) {
      // Ignora se foi cancelado (desmonte)
      if (controller.signal.aborted) return;

      if (err instanceof ErroDeAcessoRemovido) {
        setError({ code: "acesso_removido", message: "Acesso removido", details: err.message });
        setState("erro");
        return;
      }

      // Processa erro
      if (err instanceof Error) {
        // Erro de rede
        if (isNetworkError(err)) {
          setError({
            code: "network_error",
            message: "Erro de conexão",
            details: "Verifique sua conexão com a internet e tente novamente",
          });
          setState("erro");
          showToast("Erro de conexão — Verifique sua conexão com a internet e tente novamente", "erro", 4000);
          return;
        }
        // Sala não encontrada (inglês do SDK ou português do hook)
        else if (err.message.includes("not found") || err.message.includes("não encontrada") || err.message.includes("não existe")) {
          setError({
            code: "room_not_found",
            message: "Sala não encontrada",
            details: "Esta sala não existe ou foi deletada",
          });
          setState("erro");
          showToast("Sala não encontrada — Esta sala não existe ou foi deletada", "erro", 4000);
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
          setState("erro");
          showToast("Erro ao conectar — Tente novamente mais tarde.", "erro", 4000);
          return;
        }
      } else if (typeof err === "object" && err !== null && "code" in err) {
        const errorData = err as ErroDeEntradaNaSala;
        setError(errorData);
        setState("erro");

        // Trata os codigos de erro conhecidos dos nossos proprios lançamentos
        if (errorData.code === "invalid_id") {
          showToast("errorData.message — errorData.details", "erro", 4000);
          return;
        }
        // Para qualquer outro codigo de erro, mostra o aviso generico
        showToast("errorData.message ?? \"Erro desconhecido\" — errorData.details", "erro", 4000);
        return;
      } else {
        setError({
          code: "unknown",
          message: "Erro desconhecido",
          details: "Ocorreu um erro ao processar seu convite",
        });
        setState("erro");
        showToast("Erro desconhecido — Ocorreu um erro ao processar seu convite", "erro", 4000);
        return;
      }
    }
  }, [navigate, showToast]);

  /**
   * Portões determinísticos — SEM polling e SEM setTimeout:
   * o efeito re-executa quando authLoading/estaInicializando mudam, então o
   * join dispara no instante exato em que ambos os sinais ficam prontos.
   */
  useEffect(() => {
    if (authLoading || list.estaInicializando) {
      setState("carregandoFirebase");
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
        {state === "carregandoFirebase" && (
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
        {state === "carregando" && (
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
        {state === "sucesso" && (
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

        {/* ESTADO DE ERRO */}
        {state === "erro" && error && (
          <>
            <CardHeader className="text-center">
              <CardTitle className="text-red-600">Erro ao Conectar</CardTitle>
              <CardDescription>
                Não foi possível acessar a sala
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 py-6">
              {/* Alerta de erro */}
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
        {state === "ocioso" && (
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

export default PaginaDeEntradaNaSala;
