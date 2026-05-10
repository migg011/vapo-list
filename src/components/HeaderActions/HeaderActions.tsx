import { useMemo, useCallback } from "react";
import { VoiceButton } from "@/components/VoiceButton/VoiceButton";
import { ShareRoomDialog } from "@/components/ShareRoomDialog/ShareRoomDialog";
import { ParsedVoiceCommand } from "@/hooks/useVoiceRecognition";
import { useToast } from "@/components/ui/use-toast";
import { useShoppingList } from "@/hooks/useShoppingList";

/**
 * Props para HeaderActions
 */
export interface HeaderActionsProps {
  /**
   * Instância do hook useShoppingList
   */
  list: ReturnType<typeof useShoppingList>;

  /**
   * Callback quando comando de voz é executado
   */
  onVoiceCommandExecuted?: (command: ParsedVoiceCommand) => void;
}

/**
 * Componente HeaderActions
 *
 * Integra:
 * - VoiceButton para comandos de voz
 * - ShareRoomDialog para compartilhamento
 * - Botão de finalizar mês
 *
 * Gerencia automaticamente:
 * - Execução de ações de voz (add, remove, toggle)
 * - Sincronização com useShoppingList
 * - Notificações de erro
 *
 * Uso:
 * ```tsx
 * <HeaderActions
 *   list={list}
 *   onVoiceCommandExecuted={(cmd) => {
 *     showToast(`Executado: ${cmd.friendlyMessage}`);
 *   }}
 * />
 * ```
 */
export function HeaderActions({ list, onVoiceCommandExecuted }: HeaderActionsProps) {
  const { toast } = useToast();

  /**
   * Mapeia comando de voz para ação correspondente
   */
  const handleVoiceCommand = useCallback(
    async (command: ParsedVoiceCommand): Promise<void> => {
      const { action, itemName, quantity } = command;

      try {
        switch (action) {
          case "add": {
            const result = list.addItem(itemName, "outros");
            if (result.kind === "error") {
              throw new Error(result.error);
            }

            // Notificação automática é feita pelo hook,
            // aqui só registramos a execução
            onVoiceCommandExecuted?.(command);
            break;
          }

          case "remove": {
            const item = list.items.find(
              (it) =>
                it.name.toLowerCase().includes(itemName.toLowerCase()) ||
                itemName.toLowerCase().includes(it.name.toLowerCase())
            );

            if (item) {
              list.removeItem(item.id);
              toast({
                title: "✓ Removido",
                description: `"${item.name}" foi removido da lista`,
                duration: 2000,
              });
              onVoiceCommandExecuted?.(command);
            } else {
              toast({
                title: "⚠️ Item Não Encontrado",
                description: `Nenhum item chamado "${itemName}" na lista`,
                duration: 2000,
              });
            }
            break;
          }

          case "toggle_bought": {
            const item = list.items.find(
              (it) =>
                it.name.toLowerCase().includes(itemName.toLowerCase()) ||
                itemName.toLowerCase().includes(it.name.toLowerCase())
            );

            if (item) {
              list.toggleBought(item.id);
              const status = item.status === "bought" ? "desmarcado" : "marcado";
              toast({
                title: "✓ Atualizado",
                description: `"${item.name}" ${status} como comprado`,
                duration: 2000,
              });
              onVoiceCommandExecuted?.(command);
            } else {
              toast({
                title: "⚠️ Item Não Encontrado",
                description: `Nenhum item chamado "${itemName}" na lista`,
                duration: 2000,
              });
            }
            break;
          }

          case "toggle_skip": {
            const item = list.items.find(
              (it) =>
                it.name.toLowerCase().includes(itemName.toLowerCase()) ||
                itemName.toLowerCase().includes(it.name.toLowerCase())
            );

            if (item) {
              list.toggleSkip(item.id);
              const status = item.status === "skip" ? "marcado" : "pulado";
              toast({
                title: "✓ Atualizado",
                description: `"${item.name}" ${status}`,
                duration: 2000,
              });
              onVoiceCommandExecuted?.(command);
            } else {
              toast({
                title: "⚠️ Item Não Encontrado",
                description: `Nenhum item chamado "${itemName}" na lista`,
                duration: 2000,
              });
            }
            break;
          }

          default: {
            // TypeScript garante que todos os casos sejam cobertos
            const _exhaustive: never = action;
            throw new Error(`Action desconhecida: ${_exhaustive}`);
          }
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : "Erro ao executar comando";
        toast({
          title: "Erro ao Executar",
          description: errorMsg,
          variant: "destructive",
          duration: 3000,
        });
        throw err;
      }
    },
    [list, onVoiceCommandExecuted, toast]
  );

  /**
   * Callback de erro para VoiceButton
   */
  const handleVoiceError = useCallback(
    (error: string) => {
      // O toast já é mostrado pelo VoiceButton,
      // aqui só logamos se necessário
      console.error("Voice error:", error);
    },
    []
  );

  /**
   * Memoiza os componentes para evitar re-renders desnecessários
   */
  const components = useMemo(
    () => ({
      voiceButton: (
        <VoiceButton
          key="voice-button"
          onCommand={handleVoiceCommand}
          onError={handleVoiceError}
          ariaLabel="Usar comando por voz para adicionar itens"
          showLabel={false}
        />
      ),
      shareDialog: (
        <ShareRoomDialog
          key="share-dialog"
          roomId={list.sharedListId}
          generateInviteLink={list.generateInviteLink}
          triggerLabel="Compartilhar Lista"
          variant="icon"
        />
      ),
    }),
    [handleVoiceCommand, handleVoiceError, list.sharedListId, list.generateInviteLink]
  );

  return (
    <div className="flex items-center gap-2">
      {components.voiceButton}
      {components.shareDialog}
    </div>
  );
}

export default HeaderActions;
