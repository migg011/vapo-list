import { useMemo } from "react";
import { ShareRoomDialog } from "@/components/ShareRoomDialog/ShareRoomDialog";
import { useShoppingList } from "@/hooks/useShoppingList";

export interface HeaderActionsProps {
  list: ReturnType<typeof useShoppingList>;
}

export function HeaderActions({ list }: HeaderActionsProps) {
  const components = useMemo(
    () => ({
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
    [list.sharedListId, list.generateInviteLink],
  );

  return (
    <div className="flex items-center gap-2">
      {components.shareDialog}
    </div>
  );
}

export default HeaderActions;
