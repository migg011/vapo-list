import { useState, useMemo, useCallback } from 'react';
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
import { useListImport, logImportErrors } from '@/hooks/useListImport';
import { parseList, type ParsedItem } from '@/lib/parseSimpleList';
import { formatBRL } from '@/utils/formatting/formatCurrency';

interface ImportListModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onAddItem: (item: ParsedItem) => Promise<void>;
  onImportSuccess?: (count: number) => void;
}

export function ImportListModal({ isOpen, onOpenChange, onAddItem, onImportSuccess }: ImportListModalProps) {
  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [textInput, setTextInput] = useState('');

  const parsedItems = useMemo(() => {
    if (!textInput.trim()) return [];
    return parseList(textInput);
  }, [textInput]);

  const incompleteCount = useMemo(() =>
    parsedItems.filter((i) => !i.price).length,
    [parsedItems]
  );

  const { importFromText, isImporting } = useListImport(onAddItem, {
    onSuccess: (result) => {
      const formatted = formatImportResult(result);
      logImportErrors(result.errors);
      onImportSuccess?.(result.imported);
      setTimeout(() => { setTextInput(''); setStep('input'); onOpenChange(false); }, 500);
    },
  });

  const handleParse = useCallback(() => {
    if (parsedItems.length === 0) return;
    setStep('preview');
  }, [parsedItems.length]);

  const handleImport = useCallback(async () => {
    setStep('input');
    await importFromText(textInput);
  }, [textInput, importFromText]);

  const handleBack = useCallback(() => setStep('input'), []);

  const handleClose = useCallback(() => {
    setTextInput('');
    setStep('input');
    onOpenChange(false);
  }, [onOpenChange]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) handleClose(); }}>
      <DialogContent className="sm:max-w-2xl">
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
              className="w-full h-40 p-3 rounded-lg border border-border bg-background text-sm resize-none focus:outline-none focus:border-primary/60 transition-colors"
              placeholder={"Ex: arroz 3 4,99\nmacarrão 2 5,50\ncoca 12\ndetergente"}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
            />
            <DialogFooter>
              <Button variant="outline" onClick={handleClose}>Cancelar</Button>
              <Button onClick={handleParse} disabled={parsedItems.length === 0}>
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
              <Button variant="outline" onClick={handleBack}>Voltar</Button>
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