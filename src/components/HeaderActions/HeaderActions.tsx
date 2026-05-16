import { useMemo } from "react";
import { VoiceButton } from "@/components/VoiceButton/VoiceButton";
import { ShareRoomDialog } from "@/components/ShareRoomDialog/ShareRoomDialog";
import { useShoppingList } from "@/hooks/useShoppingList";

export interface HeaderActionsProps {
  list: ReturnType<typeof useShoppingList>;
  onVoiceCommandExecuted?: (command: unknown) => void;
}

export function HeaderActions({ list, onVoiceCommandExecuted }: HeaderActionsProps) {
  const components = useMemo(
    () => ({
      voiceButton: (
        <VoiceButton
          key="voice-button"
          onCommandExecuted={onVoiceCommandExecuted}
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
    [onVoiceCommandExecuted, list.sharedListId, list.generateInviteLink],
  );

  return (
    <div className="flex items-center gap-2">
      {components.voiceButton}
      {components.shareDialog}
    </div>
  );
}

export default HeaderActions;
