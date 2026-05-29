import { useState, useMemo, useCallback, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, Edit3 } from 'lucide-react';
import { useTopToast } from '@/contexts/TopToastContext';
import { parseList, type ParsedItem } from '@/lib/parseSimpleList';
import { formatBRL } from '@/utils/formatting/formatCurrency';

interface ImportListModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onAddItem: (item: ParsedItem) => Promise<void>;
}

export function ImportListModal({ isOpen, onOpenChange, onAddItem }: ImportListModalProps) {
  const { showToast } = useTopToast();
  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [textInput, setTextInput] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const importingRef = useRef(false);

  const parsedItems = useMemo(() => {
    if (!textInput.trim()) return [];
    return parseList(textInput).items;
  }, [textInput]);

  const incompleteCount = useMemo(() =>
    parsedItems.filter((i) => !i.price).length,
    [parsedItems]
  );

  const handleClose = useCallback(() => {
    if (importingRef.current) return;
    setTextInput('');
    setStep('input');
    onOpenChange(false);
  }, [onOpenChange]);

  const handleParse = useCallback(() => {
    if (parsedItems.length === 0) return;
    setStep('preview');
  }, [parsedItems.length]);

  const handleImport = useCallback(async () => {
    if (importingRef.current || parsedItems.length === 0) return;
    importingRef.current = true;
    setIsImporting(true);

    let successCount = 0;
    let errorCount = 0;

    try {
      for (const item of parsedItems) {
        if (!item.name || item.qty < 1) continue;
        try {
          await onAddItem(item);
          successCount++;
        } catch {
          errorCount++;
        }
      }

      const hasErrors = errorCount > 0;

      if (hasErrors) {
        showToast(
          `${successCount} item${successCount !== 1 ? 's' : ''} importado${successCount !== 1 ? 's' : ''} (${errorCount} falha${errorCount !== 1 ? 's' : ''})`,
          "warning",
          4000,
        );
      } else {
        showToast(
          `${successCount} item${successCount !== 1 ? 's' : ''} adicionado${successCount !== 1 ? 's' : ''}`,
          "success",
          3000,
        );
      }

      setTextInput('');
      setStep('input');
      onOpenChange(false);
    } finally {
      importingRef.current = false;
      setIsImporting(false);
    }
  }, [parsedItems, onAddItem, onOpenChange, showToast]);

  const handleBack = useCallback(() => setStep('input'), []);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !importingRef.current) handleClose(); }}>
      <DialogContent
        className="sm:max-w-2xl"
        onInteractOutside={(e) => { if (isImporting) e.preventDefault(); }}
        onEscapeKeyDown={(e) => { if (isImporting) e.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>{step === 'input' ? 'Importar lista' : 'Revisar itens'}</DialogTitle>
          <DialogDescription>
            {step === 'input'
              ? 'Cole sua lista de compras abaixo para importar em massa.'
              : `${parsedItems.length} ${parsedItems.length === 1 ? 'item encontrado' : 'itens encontrados'}${incompleteCount > 0 ? ` · ${incompleteCount} sem preço` : ''}`
            }
          </DialogDescription>
        </DialogHeader>

        {step === 'input' ? (
          <>
            <textarea
              className="w-full h-40 p-3 rounded-lg border border-border bg-background text-sm resize-none focus:outline-none focus:border-primary/60 transition-colors disabled:opacity-50"
              placeholder={"Ex: arroz 3 4,99\nmacarrão 2 5,50\ncoca 12\ndetergente"}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={isImporting}
            />
            <DialogFooter>
              <Button variant="outline" onClick={handleClose} disabled={isImporting}>
                Cancelar
              </Button>
              <Button onClick={handleParse} disabled={parsedItems.length === 0 || isImporting}>
                Revisar ({parsedItems.length})
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="max-h-64 overflow-x-auto overflow-y-auto border rounded-lg -mx-1">
              <table className="w-full text-sm min-w-[300px]">
                <thead className="bg-muted/50 sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold text-muted-foreground w-auto min-w-0">Item</th>
                    <th className="text-center px-3 py-2 font-semibold text-muted-foreground w-14 shrink-0">Qtd</th>
                    <th className="text-right px-3 py-2 font-semibold text-muted-foreground w-24 shrink-0">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {parsedItems.map((item, i) => (
                    <tr key={i} className={`${!item.price ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''}`}>
                      <td className="px-3 py-2 capitalize truncate max-w-0 min-w-0">{item.name}</td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">{item.qty}</td>
                      <td className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${item.price ? '' : 'text-muted-foreground/50'}`}>
                        {item.price ? formatBRL(item.price) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {incompleteCount > 0 && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
                <Edit3 className="h-3 w-3" />
                Itens sem valor podem ser editados após a importação
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={handleBack} disabled={isImporting}>
                Voltar
              </Button>
              <Button onClick={handleImport} disabled={isImporting}>
                {isImporting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                {isImporting ? 'Importando...' : `Importar ${parsedItems.length} ${parsedItems.length === 1 ? 'item' : 'itens'}`}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
