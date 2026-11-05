import { useState, useCallback, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/componentes/ui/dialog';
import { Button } from '@/componentes/ui/button';
import { Loader2, Edit3, FileText, Mic, Construction } from 'lucide-react';
import { useAvisoSuperior } from '@/contextos/ContextoDeAvisoSuperior';
import { analisarLista, type ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import { formatarQuantidade } from '@/utilitarios/formatacao/quantidade';
import type { SituacaoDeItemNoLote } from '@/componentes/AplicacaoDeCompras/tipos';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';

type ModalStep = 'choose' | 'text-input' | 'voice-warning' | 'preview';

interface PropsDoModalDeImportacao {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onAddItem: (item: ItemAnalisado) => Promise<SituacaoDeItemNoLote>;
}

export function ModalDeImportacao({ isOpen, onOpenChange, onAddItem }: PropsDoModalDeImportacao) {
  const { showToast } = useAvisoSuperior();
  const [step, setStep] = useState<ModalStep>('choose');
  const [textInput, setTextInput] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [parsedItems, setParsedItems] = useState<ItemAnalisado[]>([]);
  const importingRef = useRef(false);

  const incompleteCount = parsedItems.filter((i) => !i.price).length;

  const handleClose = useCallback(() => {
    if (importingRef.current) return;
    setParsedItems([]);
    setTextInput('');
    setStep('choose');
    onOpenChange(false);
  }, [onOpenChange]);

  const handleParse = useCallback(() => {
    const items = analisarLista(textInput).items;
    setParsedItems(items);
    if (items.length > 0) {
      setStep('preview');
    }
  }, [textInput]);

  const handleImport = useCallback(async () => {
    if (importingRef.current || parsedItems.length === 0) return;
    importingRef.current = true;
    setIsImporting(true);

    let successCount = 0;
    let errorCount = 0;

    try {
      for (const item of parsedItems) {
        // P2 (§11): itens por peso chegam fracionários (0,970 kg) — o
        // piso é a menor quantidade significativa, não o inteiro 1.
        if (!item.name || item.qty <= 0) continue;
        try {
          const situacao = await onAddItem(item);
          if (situacao === 'recusado') errorCount++;
          else successCount++;
        } catch (erro) {
          registrarDegradacao({ modulo: 'ImportacaoPorTexto', mensagem: 'Não foi possível importar um item.', causa: erro });
          errorCount++;
        }
      }

      const hasErrors = errorCount > 0;

      if (hasErrors) {
        showToast(
          `${successCount} item${successCount !== 1 ? 's' : ''} importado${successCount !== 1 ? 's' : ''} (${errorCount} falha${errorCount !== 1 ? 's' : ''})`,
          "aviso",
          4000,
        );
      } else {
        showToast(
          `${successCount} item${successCount !== 1 ? 's' : ''} adicionado${successCount !== 1 ? 's' : ''}`,
          "sucesso",
          3000,
        );
      }

      setParsedItems([]);
      setTextInput('');
      setStep('choose');
      onOpenChange(false);
    } finally {
      importingRef.current = false;
      setIsImporting(false);
    }
  }, [parsedItems, onAddItem, onOpenChange, showToast]);

  const handleBack = useCallback(() => setStep('text-input'), []);

  const handleChooseText = () => {
    setStep('text-input');
  };

  const handleChooseVoice = () => {
    setStep('voice-warning');
  };

  const handleBackToChoose = () => setStep('choose');
  const handleBackToTextInput = () => setStep('text-input');

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !importingRef.current) handleClose(); }}>
      <DialogContent
        className="sm:max-w-2xl"
        onInteractOutside={(e) => { if (isImporting) e.preventDefault(); }}
        onEscapeKeyDown={(e) => { if (isImporting) e.preventDefault(); }}
      >
        {step === 'choose' && (
          <>
            <DialogHeader>
              <DialogTitle>Importar lista</DialogTitle>
              <DialogDescription>
                Escolha como deseja adicionar itens à sua lista.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3 py-4">
              <button
                type="button"
                onClick={handleChooseText}
                className="flex items-center gap-4 w-full p-4 rounded-xl border border-border bg-card hover:bg-accent hover:border-primary/30 active:scale-[0.98 transition-all text-left"
              >
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <FileText className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="font-semibold text-sm text-foreground">Importar por texto</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
 Cole sua lista de compras em formato texto
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={handleChooseVoice}
                className="flex items-center gap-4 w-full p-4 rounded-xl border border-border bg-card hover:bg-accent hover:border-primary/30 active:scale-[0.98 transition-all text-left"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
                  <Mic className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <p className="font-semibold text-sm text-foreground">Importar por fala</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Dite os itens em voz alta
                  </p>
                </div>
              </button>

            </div>
            <DialogFooter>
              <Button variant="outline" onClick={handleClose}>
                Cancelar
              </Button>
            </DialogFooter>
          </>
        )}

        {step === 'voice-warning' && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Construction className="h-5 w-5 text-amber-500" />
                Oficina em obras
              </DialogTitle>
              <DialogDescription>
                Calma, coleguinha. A funcionalidade de voz ainda está sendo montada na oficina.
              </DialogDescription>
            </DialogHeader>
            <div className="py-6 flex flex-col items-center text-center gap-4">
              <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                <Construction className="h-8 w-8 text-amber-500" />
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-sm">
                Enquanto isso, deixa de preguiça e usa o teclado como todo mundo.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={handleBackToChoose}>
                Voltar
              </Button>
              <Button variant="default" onClick={handleBackToTextInput}>
                Ir para importação por texto
              </Button>
            </DialogFooter>
          </>
        )}

        {step === 'text-input' && (
          <>
            <DialogHeader>
              <DialogTitle>Importar lista</DialogTitle>
              <DialogDescription>
                Cole sua lista de compras abaixo para importar em massa.
              </DialogDescription>
            </DialogHeader>
            <textarea
              className="w-full h-40 p-3 rounded-lg border border-border bg-background text-sm resize-none focus:outline-none focus:border-primary/60 transition-colors disabled:opacity-50"
              placeholder={"Ex: arroz 3 4,99\nmacarrão 2 5,50\ncoca 12\ndetergente"}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={isImporting}
            />
            <DialogFooter>
              <Button variant="outline" onClick={handleBackToChoose} disabled={isImporting}>
                Voltar
              </Button>
              <Button onClick={handleParse} disabled={isImporting || !textInput.trim()}>
                Revisar
              </Button>
            </DialogFooter>
          </>
        )}

        {step === 'preview' && (
          <>
            <DialogHeader>
              <DialogTitle>Revisar itens</DialogTitle>
              <DialogDescription>
                {parsedItems.length} {parsedItems.length === 1 ? 'item encontrado' : 'itens encontrados'}
                {incompleteCount > 0 ? ` · ${incompleteCount} sem preço` : ''}
              </DialogDescription>
            </DialogHeader>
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
                      <td className="px-3 py-2 text-center whitespace-nowrap">{formatarQuantidade(item.qty)}</td>
                      <td className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap ${item.price ? '' : 'text-muted-foreground/50'}`}>
                        {item.price ? formatarMoeda(item.price) : '\u2014'}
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
