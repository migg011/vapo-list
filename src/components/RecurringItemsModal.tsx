import { useState, useCallback, useRef, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Check, X, RotateCcw } from "lucide-react";
import { useTopToast } from "@/contexts/TopToastContext";
import type { RecurringItemsResult, RecurringItem } from "@/lib/recurringItems";
import type { Category } from "@/types";

interface RecurringItemsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recurring: RecurringItemsResult;
  categories: Category[];
  onConfirm: (items: RecurringItem[]) => Promise<void>;
  sharedListId?: string | null;
}

export function RecurringItemsModal({
  open,
  onOpenChange,
  recurring,
  categories,
  onConfirm,
  sharedListId,
}: RecurringItemsModalProps) {
  const { showToast } = useTopToast();
  const [isImporting, setIsImporting] = useState(false);
  const importingRef = useRef(false);
  const [selectedItems, setSelectedItems] = useState<Set<string>>(() => new Set());
  const [dismissChecked, setDismissChecked] = useState(false);

  useEffect(() => {
    if (open) setDismissChecked(false);
  }, [open]);

  useEffect(() => {
    if (!open && dismissChecked && sharedListId) {
      try {
        localStorage.setItem(`vapo_list:dismiss_recurrent:${sharedListId}`, '1');
      } catch { /* localStorage may be full or unavailable */ }
    }
  }, [open, dismissChecked, sharedListId]);

  useEffect(() => {
    if (open) {
      const all = new Set<string>();
      for (const cat of recurring.categories) {
        for (const item of cat.items) {
          all.add(`${item.name}::${item.categoryId}`);
        }
      }
      setSelectedItems(all);
    }
  }, [open, recurring]);

  const toggleItem = useCallback((key: string) => {
    setSelectedItems((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const toggleCategory = useCallback((catId: string, items: RecurringItem[]) => {
    setSelectedItems((prev) => {
      const next = new Set(prev);
      const catKeys = items.map((i) => `${i.name}::${i.categoryId}`);
      const allSelected = catKeys.every((k) => next.has(k));
      for (const k of catKeys) {
        if (allSelected) {
          next.delete(k);
        } else {
          next.add(k);
        }
      }
      return next;
    });
  }, []);

  const handleConfirm = useCallback(async () => {
    if (importingRef.current) return;
    importingRef.current = true;
    setIsImporting(true);

    const selected: RecurringItem[] = [];
    for (const cat of recurring.categories) {
      for (const item of cat.items) {
        if (selectedItems.has(`${item.name}::${item.categoryId}`)) {
          selected.push(item);
        }
      }
    }

    try {
      await onConfirm(selected);
      showToast(
        `${selected.length} ${selected.length === 1 ? "item adicionado" : "itens adicionados"}`,
        "success",
        3000,
      );
    } catch {
      showToast("Erro ao adicionar itens da lista anterior", "error");
    } finally {
      importingRef.current = false;
      setIsImporting(false);
    }
  }, [recurring, selectedItems, onConfirm, showToast]);

  const handleCancel = useCallback(() => {
    if (importingRef.current) return;
    onOpenChange(false);
  }, [onOpenChange]);

  const selectedCount = selectedItems.size;
  const totalItems = recurring.totalItems;

  const getCategoryName = (catId: string) =>
    categories.find((c) => c.id === catId)?.name ?? catId;

  const getCategoryColor = (catId: string) =>
    categories.find((c) => c.id === catId)?.color ?? '#8A867C';

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !importingRef.current) onOpenChange(false); }}>
      <DialogContent
        className="sm:max-w-lg"
        onInteractOutside={(e) => { if (isImporting) e.preventDefault(); }}
        onEscapeKeyDown={(e) => { if (isImporting) e.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-primary" />
            Lista do Mês Anterior
          </DialogTitle>
          <DialogDescription>
            Com base nos seus últimos {recurring.monthsAnalyzed} meses de compras
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-80 overflow-y-auto -mx-1 space-y-3">
          {recurring.categories.map((cat) => {
            const catKeys = cat.items.map((i) => `${i.name}::${i.categoryId}`);
            const allCatSelected = catKeys.every((k) => selectedItems.has(k));
            const someCatSelected = catKeys.some((k) => selectedItems.has(k));

            return (
              <div key={cat.categoryId}>
                <button
                  type="button"
                  onClick={() => toggleCategory(cat.categoryId, cat.items)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-left transition-colors rounded hover:bg-muted/50"
                >
                  <div
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: getCategoryColor(cat.categoryId) }}
                  />
                  <span className="text-muted-foreground">
                    {getCategoryName(cat.categoryId)}
                  </span>
                  <span className="text-muted-foreground/60 ml-auto">
                    {cat.items.length}
                  </span>
                  <div className={`shrink-0 h-4 w-4 rounded border flex items-center justify-center transition-colors ${
                    allCatSelected
                      ? "bg-primary border-primary"
                      : someCatSelected
                        ? "bg-primary/20 border-primary/40"
                        : "border-muted-foreground/30"
                  }`}>
                    {allCatSelected && <Check className="h-2.5 w-2.5 text-primary-foreground" />}
                    {someCatSelected && !allCatSelected && (
                      <div className="h-1.5 w-1.5 rounded-sm bg-primary" />
                    )}
                  </div>
                </button>

                <div className="space-y-0.5 mt-0.5">
                  {cat.items.map((item) => {
                    const key = `${item.name}::${item.categoryId}`;
                    const isSelected = selectedItems.has(key);
                    const freqPct = Math.round((item.frequency / (item.totalMonths || 1)) * 100);

                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleItem(key)}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-left ${
                          isSelected
                            ? "bg-primary/10 border border-primary/20"
                            : "bg-muted/20 border border-transparent opacity-60"
                        }`}
                      >
                        <div className={`shrink-0 h-5 w-5 rounded border flex items-center justify-center transition-colors ${
                          isSelected ? "bg-primary border-primary" : "border-muted-foreground/30"
                        }`}>
                          {isSelected && <Check className="h-3.5 w-3.5 text-primary-foreground" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium capitalize truncate">{item.name}</div>
                        </div>
                        <div className="shrink-0 flex items-center gap-2">
                          <span className="text-[10px] text-muted-foreground">
                            {item.frequency}/{item.totalMonths} meses
                          </span>
                          <div className="h-1 w-8 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary/60"
                              style={{ width: `${freqPct}%` }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 pt-3">
          <Button onClick={handleConfirm} disabled={isImporting || selectedCount === 0}>
            {isImporting ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1" />
            ) : (
              <Check className="h-4 w-4 mr-1" />
            )}
            {isImporting
              ? "Adicionando..."
              : `Iniciar com ${selectedCount} ${selectedCount === 1 ? "item" : "itens"}`}
          </Button>
          <Button variant="outline" onClick={handleCancel} disabled={isImporting}>
            <X className="h-4 w-4 mr-1" />
            Cancelar
          </Button>
          <div className="flex items-center justify-center w-full mt-4">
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
      </DialogContent>
    </Dialog>
  );
}
