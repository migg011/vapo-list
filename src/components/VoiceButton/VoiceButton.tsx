import { useEffect, useMemo } from "react";
import { Mic, MicOff, Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/use-toast";
import { ParsedVoiceCommand, useVoiceCommand } from "@/hooks/useVoiceRecognition";
import { cn } from "@/lib/utils";

/**
 * Props para o componente VoiceButton
 * Define callbacks para diferentes cenários
 */
export interface VoiceButtonProps {
  /**
   * Callback chamado quando comando é executado com sucesso
   * @param command - Comando parseado
   */
  onCommandExecuted?: (command: ParsedVoiceCommand) => void;

  /**
   * Callback chamado quando há erro
   * @param error - Mensagem de erro
   */
  onError?: (error: string) => void;

  /**
   * Callback para executar ação com o comando
   * Deve ser assíncrono ou retornar Promise
   */
  onCommand: (command: ParsedVoiceCommand) => Promise<void>;

  /**
   * Label customizado para acessibilidade
   */
  ariaLabel?: string;

  /**
   * Classes CSS customizadas
   */
  className?: string;

  /**
   * Mostrar label de texto
   */
  showLabel?: boolean;
}

/**
 * Componente VoiceButton
 *
 * Botão de microfone para capturar comandos de voz.
 * Gerencia automaticamente:
 * - Estados visuais (inativo, ouvindo, processando, erro)
 * - Toasts informativos
 * - Acessibilidade (aria-labels, tooltips)
 * - Cleaning up de listeners
 *
 * Uso:
 * ```tsx
 * <VoiceButton
 *   onCommand={async (cmd) => {
 *     if (cmd.action === "add") {
 *       list.addItem(cmd.itemName, cmd.quantity);
 *     }
 *   }}
 * />
 * ```
 */
export function VoiceButton({
  onCommand,
  onCommandExecuted,
  onError,
  ariaLabel = "Comando por voz",
  className,
  showLabel = false,
}: VoiceButtonProps) {
  const { toast } = useToast();
  const voice = useVoiceCommand();

  // Gera tooltip baseado no estado
  const tooltipText = useMemo(() => {
    if (!voice.isSupported) return "Reconhecimento de voz não suportado";
    if (voice.isListening) return "Ouvindo... Fale seu comando";
    if (voice.isProcessing) return "Processando comando...";
    if (voice.lastCommand && !voice.isParseable) {
      return "Comando com baixa confiança. Tente novamente.";
    }
    return "Clique para usar comando por voz";
  }, [voice.isSupported, voice.isListening, voice.isProcessing, voice.lastCommand, voice.isParseable]);

  // Label para acessibilidade
  const label = useMemo(() => {
    if (!voice.isSupported) return "Microfone não suportado";
    if (voice.isListening) return "Ouvindo...";
    if (voice.isProcessing) return "Processando...";
    return "Comando por voz";
  }, [voice.isSupported, voice.isListening, voice.isProcessing]);

  /**
   * Toggle entre iniciar/parar gravação
   */
  const handleToggleRecording = () => {
    if (!voice.isSupported) {
      const msg = "Web Speech API não suportado neste navegador";
      onError?.(msg);
      toast({
        title: "Não Suportado",
        description: msg,
        variant: "destructive",
        duration: 3000,
      });
      return;
    }

    if (voice.isListening) {
      voice.stopListening();
    } else {
      voice.resetTranscript();
      voice.startListening();

      toast({
        title: "🎤 Ouvindo",
        description: "Fale seu comando agora",
        duration: 2000,
      });
    }
  };

  /**
   * Monitora lastCommand e executa automaticamente quando confiança é suficiente
   */
  useEffect(() => {
    if (!voice.lastCommand || voice.isListening) return;

    (async () => {
      // Se confiança é alta, executa automaticamente
      if (voice.isParseable) {
        try {
          voice.clearLastCommand();
          await voice.executeCommand(onCommand);

          // Sucesso
          onCommandExecuted?.(voice.lastCommand);
          toast({
            title: "✓ Comando Executado",
            description: voice.lastCommand.friendlyMessage,
            duration: 2000,
          });
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : "Erro ao executar comando";
          onError?.(errorMsg);
          toast({
            title: "Erro ao Executar",
            description: errorMsg,
            variant: "destructive",
            duration: 3000,
          });
        }
      }
      // Se confiança é baixa, pede confirmação
      else if (voice.hasLowConfidence && voice.lastCommand) {
        toast({
          title: "⚠️ Confiança Baixa",
          description: `Reconhecido: "${voice.lastCommand.itemName}" (${voice.lastCommand.confidence}%)`,
          duration: 4000,
        });
      }
    })();
  }, [voice.lastCommand, voice.isListening, voice.isParseable, voice.hasLowConfidence, voice, onCommand, onCommandExecuted, onError, toast]);

  /**
   * Monitora erros
   */
  useEffect(() => {
    if (voice.error) {
      onError?.(voice.error);
      toast({
        title: "Erro no Microfone",
        description: voice.error,
        variant: "destructive",
        duration: 3000,
      });
    }
  }, [voice.error, onError, toast]);

  // Determina ícone baseado no estado
  const Icon =
    voice.isListening || voice.isProcessing ? (
      voice.isProcessing ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Mic className="h-4 w-4 animate-pulse" />
      )
    ) : voice.isSupported ? (
      <Mic className="h-4 w-4" />
    ) : (
      <AlertCircle className="h-4 w-4" />
    );

  // Determina estado visual
  const isActive = voice.isListening || voice.isProcessing;
  const isError = !voice.isSupported || !!voice.error;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon"
          variant={isError ? "destructive" : isActive ? "secondary" : "ghost"}
          onClick={handleToggleRecording}
          disabled={!voice.isSupported || voice.isProcessing}
          aria-label={ariaLabel}
          aria-pressed={voice.isListening}
          className={cn(
            "relative transition-all duration-200",
            isActive && "ring-2 ring-primary ring-offset-2",
            className
          )}
          title={label}
        >
          {Icon}
          {/* Indicador de atividade ao vivo */}
          {voice.isListening && (
            <span className="absolute inset-0 rounded-md border-2 border-primary animate-pulse" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs">
        <p className="text-sm">{tooltipText}</p>
        {voice.lastCommand && !voice.isListening && (
          <p className="text-xs text-muted-foreground mt-1">
            Último: "{voice.lastCommand.itemName}" ({voice.lastCommand.confidence}%)
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
