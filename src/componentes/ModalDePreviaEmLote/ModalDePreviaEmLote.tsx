import { useState, useCallback, useRef, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/componentes/ui/dialog";
import { Button } from "@/componentes/ui/button";
import { Loader2, Check, X } from "lucide-react";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import { formatarQuantidade } from "@/utilitarios/formatacao/quantidade";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { ItemAnalisado } from "@/biblioteca/analisarListaDeCompras";

interface PropsDoModalDePreviaEmLote {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: Array<{ raw: string; parsed: ItemAnalisado }>;
  onConfirm: (items: ItemAnalisado[]) => Promise<void>;
  onCancel: () => void;
}

export function ModalDePreviaEmLote({ open, onOpenChange, items, onConfirm, onCancel }: PropsDoModalDePreviaEmLote) {
  const { showToast } = useAvisoSuperior();
  const [isImporting, setIsImporting] = useState(false);
  const importingRef = useRef(false);
  const [selectedItems, setSelectedItems] = useState<Set<number>>(() => new Set(items.map((_, i) => i)));

  useEffect(() => {
    // Guard: com o modal fechado (ou vazio) não há seleção visível —
    // o setState de Set novo por mudança de `items` era render à toa.
    if (!open || items.length === 0) return;
    setSelectedItems(new Set(items.map((_, i) => i)));
  }, [open, items]);

  const toggleItem = useCallback((index: number) => {
    setSelectedItems((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        if (next.size > 1) next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }, []);

  const handleConfirm = useCallback(async () => {
    if (importingRef.current) return;
    importingRef.current = true;
    setIsImporting(true);

    const selected = items.filter((_, i) => selectedItems.has(i)).map((item) => item.parsed);

    try {
      await onConfirm(selected);
      showToast(`${selected.length} ${selected.length === 1 ? "item adicionado" : "itens adicionados"}`, "sucesso", 3000);
    } catch (erro) {
      registrarDegradacao({
        modulo: "ModalDePreviaEmLote",
        mensagem: "Falha ao adicionar os itens selecionados.",
        causa: erro,
      });
      showToast("Erro ao adicionar itens", "erro");
    } finally {
      importingRef.current = false;
      setIsImporting(false);
    }
  }, [items, selectedItems, onConfirm, showToast]);

  const handleCancel = useCallback(() => {
    if (importingRef.current) return;
    onCancel();
  }, [onCancel]);

  const totalItems = items.length;
  const selectedCount = selectedItems.size;
  const totalPrice = items
    .filter((_, i) => selectedItems.has(i))
    .reduce((sum, item) => sum + (item.parsed.price ?? 0), 0);

  return (
    <Dialog open={open} onOpenChange={(open) => { if (!open && !importingRef.current) onOpenChange(false); }}>
      <DialogContent
        className="sm:max-w-lg"
        onInteractOutside={(e) => { if (isImporting) e.preventDefault(); }}
        onEscapeKeyDown={(e) => { if (isImporting) e.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>Lista detectada</DialogTitle>
          <DialogDescription>
            {totalItems} {totalItems === 1 ? "item encontrado" : "itens encontrados"} — selecione os que deseja adicionar
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-72 overflow-y-auto -mx-1">
          <div className="space-y-1">
            {items.map((item, i) => {
              const isSelected = selectedItems.has(i);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => toggleItem(i)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                    isSelected
                      ? "bg-primary/10 border border-primary/20"
                      : "bg-muted/30 border border-transparent opacity-60"
                  }`}
                >
                  <div className={`shrink-0 h-5 w-5 rounded border flex items-center justify-center transition-colors ${
                    isSelected ? "bg-primary border-primary" : "border-muted-foreground/30"
                  }`}>
                    {isSelected && <Check className="h-3.5 w-3.5 text-primary-foreground" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium capitalize truncate">{item.parsed.name}</div>
                  </div>
                  <div className="shrink-0 text-xs text-muted-foreground">qtd {formatarQuantidade(item.parsed.qty)}</div>
                  <div className={`shrink-0 font-mono tabular-nums text-xs ${item.parsed.price ? "text-foreground" : "text-muted-foreground/50"}`}>
                    {item.parsed.price ? formatarMoeda(item.parsed.price) : "—"}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {totalPrice > 0 && (
          <div className="flex justify-between text-xs text-muted-foreground px-1">
            <span>Total estimado</span>
            <span className="font-mono tabular-nums text-foreground">{formatarMoeda(totalPrice)}</span>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleCancel} disabled={isImporting}>
            <X className="h-4 w-4 mr-1" />
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={isImporting || selectedCount === 0}>
            {isImporting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Check className="h-4 w-4 mr-1" />}
            {isImporting ? "Adicionando..." : `Adicionar ${selectedCount} ${selectedCount === 1 ? "item" : "itens"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
