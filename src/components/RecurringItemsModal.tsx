import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Check, Plus, RotateCcw } from "lucide-react";
import { normalizeForDedupSorted } from "@/lib/textUtils";
import type { SuggestedItem } from "@/services/analytics/getRecurrentItems";
import type { Item } from "@/types";

interface RecurringItemsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: SuggestedItem[];
  isLoading: boolean;
  listItems: Item[];
  onAddItem: (item: SuggestedItem) => Promise<boolean>;
  onAddAll: (items: SuggestedItem[]) => Promise<void>;
  sharedListId?: string | null;
}

function formatPrice(value?: number): string {
  if (value === undefined || value === null) return "";
  return `R$ ${value.toFixed(2).replace(".", ",")}`;
}

function qtyLabel(qty: number): string {
  return qty === 1 ? "" : `${qty}x `;
}

export function RecurringItemsModal({
  open,
  onOpenChange,
  items,
  isLoading,
  listItems,
  onAddItem,
  onAddAll,
  sharedListId,
}: RecurringItemsModalProps) {
  const [isImporting, setIsImporting] = useState(false);
  const importingRef = useRef(false);
  const [addedKeys, setAddedKeys] = useState<Set<string>>(() => new Set());
  const [dismissChecked, setDismissChecked] = useState(false);

  const existingSet = useMemo(
    () => new Set(listItems.map((i) => normalizeForDedupSorted(i.name))),
    [listItems],
  );

  useEffect(() => {
    if (open) {
      setDismissChecked(false);
      setAddedKeys(new Set());
    }
  }, [open]);

  useEffect(() => {
    if (!open && dismissChecked && sharedListId) {
      try {
        localStorage.setItem(`vapo_list:dismiss_recurrent:${sharedListId}`, "1");
      } catch { /* */ }
    }
  }, [open, dismissChecked, sharedListId]);

  const handleAddItem = useCallback(
    async (item: SuggestedItem) => {
      if (importingRef.current) return;
      const key = normalizeForDedupSorted(item.name);
      if (existingSet.has(key)) return;
      if (addedKeys.has(key)) return;

      const added = await onAddItem(item);
      if (added) {
        setAddedKeys((prev) => new Set(prev).add(key));
      }
    },
    [onAddItem, existingSet, addedKeys],
  );

  const handleAddAll = useCallback(async () => {
    if (importingRef.current || items.length === 0) return;
    importingRef.current = true;
    setIsImporting(true);

    try {
      const toAdd = items.filter(
        (it) =>
          !existingSet.has(normalizeForDedupSorted(it.name)) &&
          !addedKeys.has(normalizeForDedupSorted(it.name)),
      );
      if (toAdd.length === 0) return;

      await onAddAll(toAdd);
      const newKeys = new Set(addedKeys);
      for (const it of toAdd) newKeys.add(normalizeForDedupSorted(it.name));
      setAddedKeys(newKeys);
      onOpenChange(false);
    } finally {
      importingRef.current = false;
      setIsImporting(false);
    }
  }, [items, existingSet, addedKeys, onAddAll, onOpenChange]);

  const pendingAddCount = useMemo(
    () =>
      items.filter(
        (it) =>
          !existingSet.has(normalizeForDedupSorted(it.name)) &&
          !addedKeys.has(normalizeForDedupSorted(it.name)),
      ).length,
    [items, existingSet, addedKeys],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !importingRef.current) onOpenChange(false);
      }}
    >
      <DialogContent
        className="sm:max-w-lg"
        onInteractOutside={(e) => {
          if (isImporting) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (isImporting) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-primary" />
            Lista do Mês Anterior
          </DialogTitle>
          <DialogDescription>
            Toque em um item para adicioná-lo à lista
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            <span className="ml-2 text-sm text-muted-foreground">
              Carregando sugestões...
            </span>
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            Nenhum item recorrente encontrado nos últimos meses.
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto -mx-1 space-y-1">
            {items.map((item) => {
              const key = normalizeForDedupSorted(item.name);
              const isExisting = existingSet.has(key);
              const isAdded = addedKeys.has(key);
              const isDisabled = isExisting || isAdded;

              return (
                <button
                  key={item.fingerprint}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handleAddItem(item)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                    isDisabled
                      ? "opacity-40 cursor-default"
                      : "hover:bg-muted/50 active:bg-muted/80 cursor-pointer"
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="font-medium capitalize truncate">
                      {qtyLabel(item.qty)}
                      {item.name}
                    </div>
                    {item.price !== undefined && (
                      <div className="text-xs text-muted-foreground/60 mt-0.5">
                        {formatPrice(item.price)}{" "}
                        <span className="text-[10px]">(média paga)</span>
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5">
                    {isExisting ? (
                      <span className="text-[11px] text-muted-foreground/40">
                        já está na lista
                      </span>
                    ) : isAdded ? (
                      <Check className="h-4 w-4 text-primary" />
                    ) : (
                      <Plus className="h-4 w-4 text-muted-foreground/60" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {!isLoading && items.length > 0 && (
          <div className="flex flex-col gap-2 pt-3">
            <Button
              onClick={handleAddAll}
              disabled={isImporting || pendingAddCount === 0}
            >
              {isImporting ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <Check className="h-4 w-4 mr-1" />
              )}
              {isImporting
                ? "Adicionando..."
                : `Adicionar Todos os ${pendingAddCount} ${pendingAddCount === 1 ? "Item" : "Itens"}`}
            </Button>
            <div className="flex items-center justify-center w-full mt-2">
              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={dismissChecked}
                  onChange={(e) => setDismissChecked(e.target.checked)}
                  className="h-3.5 w-3.5 rounded-sm border border-border accent-[hsl(var(--primary))]"
                />
                Não abrir automaticamente para esta sala
              </label>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
