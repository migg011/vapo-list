import { useCallback, useState } from "react";
import { Check, Copy, Share2, Link2, QrCode } from "lucide-react";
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
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";


/**
 * Props do componente DialogoDeCompartilhamento
 */
export interface PropsDoDialogoDeCompartilhamento {
  /**
   * ID da sala a ser compartilhada
   */
  roomId: string | null;

  /**
   * Função para gerar link (usualmente do hook useListaDeCompras)
   * @param id - ID da sala
   * @returns URL completa do link
   */
  gerarLinkDeConvite: (id: string) => string;

  /**
   * Texto do botão trigger
   */
  triggerLabel?: string;

  /**
   * Mostrar como ícone ou botão
   */
  variant?: "icon" | "button";

  /**
   * Classes customizadas para o trigger
   */
  triggerClassName?: string;
}

/**
 * Componente DialogoDeCompartilhamento
 *
 * Exibe um diálogo para compartilhamento de link de convite.
 * Gerencia:
 * - Cópia para clipboard
 * - Compartilhamento via Web Share API
 * - QR Code (se disponível)
 * - Estados de sucesso/erro
 *
 * Uso:
 * ```tsx
 * <DialogoDeCompartilhamento
 *   roomId={list.idDaSala}
 *   gerarLinkDeConvite={list.gerarLinkDeConvite}
 * />
 * ```
 */
export function DialogoDeCompartilhamento({
  roomId,
  gerarLinkDeConvite,
  triggerLabel = "Compartilhar",
  variant = "icon",
  triggerClassName,
}: PropsDoDialogoDeCompartilhamento) {
  const { showToast } = useAvisoSuperior();
  const [isOpen, setIsOpen] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [hasQRSupport] = useState(() => {
    // Verifica se QR Code pode ser gerado (seria via biblioteca, não está implementada aqui)
    return false;
  });

  // Gera link completo se room existe
  const inviteLink = roomId ? gerarLinkDeConvite(roomId) : null;

  /**
   * Copia link para clipboard
   */
  const handleCopyLink = useCallback(async () => {
    if (!inviteLink) return;

    setIsCopying(true);
    try {
      await navigator.clipboard.writeText(inviteLink);
      showToast("✓ Copiado — Link de convite copiado para a área de transferência", "sucesso", 2000);
    } catch (erro) {
      registrarDegradacao({
        modulo: "DialogoDeCompartilhamento",
        mensagem: "Falha ao copiar o link de convite.",
        causa: erro,
      });
      showToast("Erro - Não foi possível copiar o link", "erro", 2000);
    } finally {
      setIsCopying(false);
    }
  }, [inviteLink, showToast]);

  /**
   * Compartilha via Web Share API (se disponível)
   */
  const handleShare = useCallback(async () => {
    if (!inviteLink || !navigator.share) {
      showToast("Não Suportado — Seu navegador não suporta compartilhamento direto", "aviso", 2000);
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
    } catch (err) {
      // O usuário cancelou o compartilhamento: não é erro real.
      if ((err as Error).name !== "AbortError") {
        registrarDegradacao({
          modulo: "DialogoDeCompartilhamento",
          mensagem: "Falha ao compartilhar o link de convite.",
          causa: err,
        });
      }
    }
  }, [inviteLink, showToast]);

  /**
   * Copia para WhatsApp
   */
  const handleShareWhatsApp = useCallback(() => {
    if (!inviteLink) return;

    const text = encodeURIComponent(
      `Acesse minha lista de compras compartilhada:\n${inviteLink}`
    );
    const whatsappUrl = `https://wa.me/?text=${text}`;
    window.open(whatsappUrl, "_blank");

    showToast("✓ Redirecionando — Abrindo WhatsApp...", "informacao", 1500);

    setIsOpen(false);
  }, [inviteLink, showToast]);

  /**
   * Determina o conteúdo do trigger
   */
  const TriggerContent = () => {
    if (variant === "icon") {
      return <Share2 className="h-4 w-4" />;
    }
    return (
      <>
        <Share2 className="h-4 w-4 mr-2" />
        {triggerLabel}
      </>
    );
  };

  if (!roomId || !inviteLink) {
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
          <TriggerContent />
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Compartilhar Lista</DialogTitle>
          <DialogDescription>
            Convide outras pessoas para acessar sua lista de compras
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Link Container */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">
              Link de Convite
            </label>
            <div className="flex gap-2">
              <Input
                readOnly
                value={inviteLink}
                className="font-mono text-xs"
                onClick={(e) => e.currentTarget.select()}
              />
              <Button
                size="icon"
                onClick={handleCopyLink}
                disabled={isCopying}
                className="shrink-0"
              >
                {isCopying ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Clique no input ou no botão de cópia para copiar
            </p>
          </div>

          {/* Room Code Badge */}
          <div className="flex items-center gap-2 p-3 rounded-lg bg-muted">
            <Link2 className="h-4 w-4 text-muted-foreground" />
            <div className="flex-1">
              <p className="text-sm font-medium">Código da Sala</p>
              <Badge variant="secondary" className="mt-1 font-mono">
                {roomId}
              </Badge>
            </div>
          </div>

          {/* Info Alert */}
          <Alert>
            <AlertDescription className="text-xs">
              ℹ️ Compartilhe este link com outras pessoas para que elas possam
              acessar sua lista em tempo real, sem necessidade de login.
            </AlertDescription>
          </Alert>

          {/* Action Buttons */}
          <div className="space-y-2">
            {/* Native Share API */}
            {typeof navigator.share === 'function' && (
              <Button
                variant="outline"
                className="w-full"
                onClick={handleShare}
              >
                <Share2 className="h-4 w-4 mr-2" />
                Compartilhar
              </Button>
            )}

            {/* WhatsApp Share */}
            <Button
              variant="outline"
              className="w-full"
              onClick={handleShareWhatsApp}
            >
              <svg
                className="h-4 w-4 mr-2"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.67-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421-7.403h-.004a9.87 9.87 0 00-9.746 9.798c0 2.702.738 5.335 2.138 7.61l-2.27 6.795 6.994-2.267c2.21 1.308 4.756 2 7.332 2 9.76 0 17.331-7.51 17.331-16.74S21.451 2.042 11.688 2.042c-4.533 0-8.776 1.993-11.67 5.16" />
              </svg>
              WhatsApp
            </Button>

            {/* Copy Link */}
            <Button
              variant="default"
              className="w-full"
              onClick={handleCopyLink}
              disabled={isCopying}
            >
              {isCopying ? (
                <>
                  <Check className="h-4 w-4 mr-2" />
                  Copiado!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 mr-2" />
                  Copiar Link
                </>
              )}
            </Button>
          </div>

          {/* QR Code section (for future implementation) */}
          {hasQRSupport && (
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-medium">QR Code</p>
              <div className="flex justify-center p-4 bg-muted rounded-lg">
                <QrCode className="h-8 w-8 text-muted-foreground" />
              </div>
              <p className="text-xs text-center text-muted-foreground">
                Escaneie o código para acessar a lista
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
