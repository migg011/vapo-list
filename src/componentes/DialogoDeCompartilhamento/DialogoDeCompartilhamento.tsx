import { useCallback, useState } from "react";
import { Check, Copy, Share2, Link2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/componentes/ui/dialog";
import { Button } from "@/componentes/ui/button";
import { Input } from "@/componentes/ui/input";
import { Alert, AlertDescription } from "@/componentes/ui/alert";
import { Badge } from "@/componentes/ui/badge";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import type { SalaDoIndice } from "@/servicos/salas/indiceDeSalas";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

export interface PropsDoDialogoDeCompartilhamento {
  /** Sala ativa; é a seleção inicial quando ela pertence ao usuário. */
  roomId: string | null;
  /** Só as salas que o usuário POSSUI podem ser compartilhadas por ele. */
  salas: SalaDoIndice[];
  gerarLinkDeConvite: (id: string) => string;
  triggerLabel?: string;
  variant?: "icon" | "button";
  triggerClassName?: string;
}

/**
 * Compartilhamento SELETIVO: o dono escolhe explicitamente qual sala vai no
 * link/código. O destinatário acessa só essa sala — as demais nunca aparecem
 * no convite. Sem nenhuma sala do dono, o gatilho nem é renderizado.
 */
export function DialogoDeCompartilhamento({
  roomId,
  salas,
  gerarLinkDeConvite,
  triggerLabel = "Compartilhar",
  variant = "icon",
  triggerClassName,
}: PropsDoDialogoDeCompartilhamento) {
  const { showToast } = useAvisoSuperior();
  const [isOpen, setIsOpen] = useState(false);
  const [idEscolhido, setIdEscolhido] = useState<string | null>(null);

  const salaSelecionada =
    salas.find((sala) => sala.idDaSala === idEscolhido) ??
    salas.find((sala) => sala.idDaSala === roomId) ??
    salas[0];

  const inviteLink = salaSelecionada
    ? gerarLinkDeConvite(salaSelecionada.idDaSala)
    : null;

  const copiar = useCallback(
    async (texto: string, mensagemDeSucesso: string) => {
      try {
        await navigator.clipboard.writeText(texto);
        showToast(mensagemDeSucesso, "sucesso", 2000);
      } catch (erro) {
        registrarDegradacao({
          modulo: "DialogoDeCompartilhamento",
          mensagem: "Falha ao copiar o convite para a área de transferência.",
          causa: erro,
        });
        showToast("Erro - Não foi possível copiar", "erro", 2000);
      }
    },
    [showToast],
  );

  const handleCopyLink = useCallback(() => {
    if (!inviteLink) return;
    void copiar(inviteLink, "✓ Copiado — Link de convite copiado");
  }, [inviteLink, copiar]);

  const handleCopyCode = useCallback(() => {
    if (!salaSelecionada) return;
    void copiar(salaSelecionada.idDaSala, "✓ Copiado — Código da sala copiado");
  }, [salaSelecionada, copiar]);

  const handleShare = useCallback(async () => {
    if (!inviteLink) return;
    if (!navigator.share) {
      showToast(
        "Não Suportado — Seu navegador não suporta compartilhamento direto",
        "aviso",
        2000,
      );
      return;
    }

    try {
      await navigator.share({
        title: "Minha Lista de Compras",
        text: "Junte-se à minha lista de compras compartilhada!",
        url: inviteLink,
      });
      showToast("✓ Compartilhado — Link compartilhado com sucesso", "sucesso", 2000);
      setIsOpen(false);
    } catch (erro) {
      // O usuário cancelou o compartilhamento: não é erro real.
      if ((erro as Error).name !== "AbortError") {
        registrarDegradacao({
          modulo: "DialogoDeCompartilhamento",
          mensagem: "Falha ao compartilhar o link de convite.",
          causa: erro,
        });
      }
    }
  }, [inviteLink, showToast]);

  const handleShareWhatsApp = useCallback(() => {
    if (!inviteLink) return;

    const texto = encodeURIComponent(
      `Acesse minha lista de compras compartilhada:\n${inviteLink}`,
    );
    window.open(`https://wa.me/?text=${texto}`, "_blank");
    showToast("✓ Redirecionando — Abrindo WhatsApp...", "informacao", 1500);
    setIsOpen(false);
  }, [inviteLink, showToast]);

  if (!salaSelecionada || !inviteLink) {
    return null;
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          size={variant === "icon" ? "icon" : "default"}
          variant={variant === "icon" ? "ghost" : "outline"}
          className={triggerClassName}
          title={triggerLabel}
        >
          <Share2 className="h-4 w-4" />
          {variant === "button" && <span className="ml-2">{triggerLabel}</span>}
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Compartilhar sala</DialogTitle>
          <DialogDescription>
            Escolha qual sala vai no convite. Quem receber o link acessa
            somente ela.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <span className="text-sm font-medium text-foreground">
              Sala para compartilhar
            </span>
            <div
              role="radiogroup"
              aria-label="Sala para compartilhar"
              className="space-y-1"
            >
              {salas.map((sala) => {
                const selecionada = sala.idDaSala === salaSelecionada.idDaSala;
                return (
                  <button
                    key={sala.idDaSala}
                    type="button"
                    role="radio"
                    aria-checked={selecionada}
                    onClick={() => setIdEscolhido(sala.idDaSala)}
                    className={`w-full text-left rounded-lg px-2 py-2 flex items-center gap-2 transition-colors ${
                      selecionada
                        ? "bg-accent text-accent-foreground"
                        : "hover:bg-muted/60 text-foreground"
                    }`}
                  >
                    <span className="w-3.5 shrink-0">
                      {selecionada && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <span className="flex flex-col min-w-0">
                      <span className="text-sm font-medium truncate">
                        {sala.rotulo}
                      </span>
                      <span className="text-[10px] font-mono text-muted-foreground truncate">
                        {sala.idDaSala}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">
              Link de Convite
            </label>
            <div className="flex gap-2">
              <Input
                readOnly
                value={inviteLink}
                className="font-mono text-xs"
                onClick={(evento) => evento.currentTarget.select()}
              />
              <Button
                size="icon"
                onClick={handleCopyLink}
                title="Copiar link de convite"
                aria-label="Copiar link de convite"
                className="shrink-0"
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Clique no input ou no botão de cópia para copiar
            </p>
          </div>

          <div className="flex items-center gap-2 p-3 rounded-lg bg-muted">
            <Link2 className="h-4 w-4 text-muted-foreground" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">Código da Sala</p>
              <Badge variant="secondary" className="mt-1 font-mono">
                {salaSelecionada.idDaSala}
              </Badge>
            </div>
            <Button
              size="icon"
              variant="ghost"
              onClick={handleCopyCode}
              title="Copiar código"
              aria-label="Copiar código da sala"
              className="shrink-0"
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>

          <Alert>
            <AlertDescription className="text-xs">
              ℹ️ Compartilhe este link com outras pessoas para que elas possam
              acessar a sala escolhida em tempo real, sem necessidade de login.
              As suas outras salas não são compartilhadas.
            </AlertDescription>
          </Alert>

          <div className="space-y-2">
            {typeof navigator.share === "function" && (
              <Button variant="outline" className="w-full" onClick={handleShare}>
                <Share2 className="h-4 w-4 mr-2" />
                Compartilhar
              </Button>
            )}

            <Button variant="outline" className="w-full" onClick={handleShareWhatsApp}>
              <svg
                className="h-4 w-4 mr-2"
                fill="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.67-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421-7.403h-.004a9.87 9.87 0 00-9.746 9.798c0 2.702.738 5.335 2.138 7.61l-2.27 6.795 6.994-2.267c2.21 1.308 4.756 2 7.332 2 9.76 0 17.331-7.51 17.331-16.74S21.451 2.042 11.688 2.042c-4.533 0-8.776 1.993-11.67 5.16" />
              </svg>
              WhatsApp
            </Button>

            <Button variant="default" className="w-full" onClick={handleCopyLink}>
              <Copy className="h-4 w-4 mr-2" />
              Copiar Link
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
