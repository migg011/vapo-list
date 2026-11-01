import { useMemo } from "react";
import { DialogoDeCompartilhamento } from "@/componentes/DialogoDeCompartilhamento/DialogoDeCompartilhamento";
import { useListaDeCompras } from "@/ganchos/nucleo/useListaDeCompras";

export interface PropsDasAcoesDoCabecalho {
  list: ReturnType<typeof useListaDeCompras>;
}

export function AcoesDoCabecalho({ list }: PropsDasAcoesDoCabecalho) {
  const components = useMemo(
    () => ({
      shareDialog: (
        <DialogoDeCompartilhamento
          key="share-dialog"
          roomId={list.idDaSala}
          salas={list.salasDoDono}
          gerarLinkDeConvite={list.gerarLinkDeConvite}
          triggerLabel="Compartilhar Lista"
          variant="icon"
        />
      ),
    }),
    [list.idDaSala, list.salasDoDono, list.gerarLinkDeConvite],
  );

  return (
    <div className="flex items-center gap-2">
      {components.shareDialog}
    </div>
  );
}

export default AcoesDoCabecalho;
