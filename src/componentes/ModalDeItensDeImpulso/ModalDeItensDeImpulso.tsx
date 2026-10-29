import { useState, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/componentes/ui/dialog";
import { Button } from "@/componentes/ui/button";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import { formatarQuantidade } from "@/utilitarios/formatacao/quantidade";
import type { ItemAnalisado } from "@/biblioteca/analisarListaDeCompras";

interface PropsDoModalDeItensDeImpulso {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: ItemAnalisado[];
  onAddToHistory: (items: ItemAnalisado[]) => Promise<void>;
  onDiscard: () => void;
}

export function ModalDeItensDeImpulso({
  open,
  onOpenChange,
  items,
  onAddToHistory,
  onDiscard,
}: PropsDoModalDeItensDeImpulso) {
  const [isProcessing, setIsProcessing] = useState(false);
  const processingRef = useRef(false);

  const handleAdd = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    setIsProcessing(true);
    try {
      await onAddToHistory(items);
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
    }
  }, [items, onAddToHistory]);

  const handleDiscard = useCallback(() => {
    if (processingRef.current) return;
    onDiscard();
  }, [onDiscard]);

  return (
    <Dialog open={open} onOpenChange={(open) => { if (!open && !processingRef.current) onOpenChange(false); }}>
      <DialogContent
        className="sm:max-w-md"
        onInteractOutside={(e) => { if (isProcessing) e.preventDefault(); }}
        onEscapeKeyDown={(e) => { if (isProcessing) e.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>Itens extras detectados</DialogTitle>
          <DialogDescription>
            {items.length} {items.length === 1 ? "item não encontrado" : "itens não encontrados"} na sua lista
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-64 overflow-y-auto -mx-1">
          <div className="space-y-1">
            {items.map((item, i) => (
              <div
                key={i}
                className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm bg-muted/30"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-medium capitalize truncate">{item.name}</div>
                </div>
                <div className="shrink-0 text-xs text-muted-foreground">qtd {formatarQuantidade(item.qty)}</div>
                <div className="shrink-0 font-mono tabular-nums text-xs">
                  {item.price ? formatarMoeda(item.price) : "—"}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <Button onClick={handleAdd} disabled={isProcessing}>
            {isProcessing ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1" />
            ) : (
              <Plus className="h-4 w-4 mr-1" />
            )}
            {isProcessing ? "Adicionando..." : `Adicionar ao Histórico (${items.length})`}
          </Button>
          <Button variant="outline" onClick={handleDiscard} disabled={isProcessing}>
            <Trash2 className="h-4 w-4 mr-1" />
            Descartar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
