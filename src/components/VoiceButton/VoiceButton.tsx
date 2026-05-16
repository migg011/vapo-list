import { useTopToast } from "@/contexts/TopToastContext";
import { Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const COMING_SOON_MESSAGES = [
  "O Vapo ainda está aprendendo a ouvir você 👀",
  "Função de voz chegando em breve 🎤",
  "Em breve você vai ditar sua lista por aqui 🗣️",
  "Recurso de voz em construção... 🛠️",
  "O microfone está em pausa por enquanto 😄",
];

export interface VoiceButtonProps {
  onCommandExecuted?: (command: unknown) => void;
  onError?: (error: string) => void;
  onCommand?: (command: unknown) => Promise<void>;
  ariaLabel?: string;
  className?: string;
  showLabel?: boolean;
}

export function VoiceButton({
  ariaLabel = "Comando por voz",
  className,
}: VoiceButtonProps) {
  const { showToast } = useTopToast();

  const handleClick = () => {
    const msg =
      COMING_SOON_MESSAGES[Math.floor(Math.random() * COMING_SOON_MESSAGES.length)];
    showToast(msg, "info");
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          onClick={handleClick}
          aria-label={ariaLabel}
          className={cn(
            "relative transition-all duration-200 opacity-60 hover:opacity-100",
            className,
          )}
        >
          <Mic className="h-4 w-4" />
          <span className="absolute -top-1 -right-1 text-[8px] font-bold bg-primary/15 text-primary px-1 rounded-sm leading-tight select-none">
            BETA
          </span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs">
        <p className="text-sm">Comando por voz — em breve</p>
      </TooltipContent>
    </Tooltip>
  );
}
