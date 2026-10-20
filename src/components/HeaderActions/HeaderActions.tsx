import { useMemo } from "react";
import { ShareRoomDialog } from "@/components/ShareRoomDialog/ShareRoomDialog";
import { useListaDeCompras } from "@/ganchos/nucleo/useListaDeCompras";

export interface HeaderActionsProps {
  list: ReturnType<typeof useListaDeCompras>;
}

export function HeaderActions({ list }: HeaderActionsProps) {
  const components = useMemo(
    () => ({
      shareDialog: (
        <ShareRoomDialog
          key="share-dialog"
          roomId={list.idDaSala}
          gerarLinkDeConvite={list.gerarLinkDeConvite}
          triggerLabel="Compartilhar Lista"
          variant="icon"
        />
      ),
    }),
    [list.idDaSala, list.gerarLinkDeConvite],
  );

  return (
    <div className="flex items-center gap-2">
      {components.shareDialog}
    </div>
  );
}

export default HeaderActions;
