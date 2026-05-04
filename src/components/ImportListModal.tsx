/**
 * ImportListModal.tsx
 *
 * Modal para importação em massa de itens a partir de texto bruto.
 *
 * RESPONSABILIDADES:
 * - Exibir/ocultar modal
 * - Fornecer textarea para input bruto
 * - Botões: Cancelar, Importar
 * - Exibir estado (loading, progresso, resultado)
 * - Delegar lógica de parsing/criação ao hook
 *
 * NÃO FAZ:
 * - Não contém lógica de parsing (parseList via hook)
 * - Não contém lógica de criação de item (addItem via hook)
 * - Não manipula estado global além de modal open/close
 */

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useListImport, formatImportResult, logImportErrors } from '@/hooks/useListImport';
import type { ParsedItem } from '@/lib/parseSimpleList';

// ============================================================================
// TIPOS
// ============================================================================

interface ImportListModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onAddItem: (item: ParsedItem) => Promise<void>;
  onImportSuccess?: (count: number) => void;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'warning') => void;
}

// ============================================================================
// COMPONENTE
// ============================================================================

export function ImportListModal({
  isOpen,
  onOpenChange,
  onAddItem,
  onImportSuccess,
  onShowToast,
}: ImportListModalProps) {
  const [textInput, setTextInput] = useState('');
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0 });

  // Hook com lógica de importação
  const { importFromText, isImporting, lastResult } = useListImport(
    onAddItem,
    {
      onSuccess: (result) => {
        const formatted = formatImportResult(result);
        onShowToast?.(formatted.message, formatted.type);
        
        if (formatted.details) {
          console.info(`[ImportModal] ${formatted.details}`);
        }

        logImportErrors(result.errors);
        onImportSuccess?.(result.imported);

        // Limpa modal após sucesso
        setTimeout(() => {
          setTextInput('');
          setImportProgress({ current: 0, total: 0 });
          onOpenChange(false);
        }, 500);
      },
      onError: (error) => {
        onShowToast?.(
          `Erro na importação: ${error.message}`,
          'error'
        );
      },
      onProgress: (current, total) => {
        setImportProgress({ current, total });
      },
    }
  );

  // ────────────────────────────────────────────────────
  // HANDLERS
  // ────────────────────────────────────────────────────

  const handleImportClick = async () => {
    if (!textInput.trim()) {
      onShowToast?.('Cole uma lista antes de importar', 'warning');
      return;
    }

    await importFromText(textInput);
  };

  const handleCancel = () => {
    setTextInput('');
    setImportProgress({ current: 0, total: 0 });
    onOpenChange(false);
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // Deixa o comportamento padrão do paste funcionar
    // Mas podia fazer pré-processamento aqui se necessário
  };

  // ────────────────────────────────────────────────────
  // RENDERIZAÇÃO
  // ────────────────────────────────────────────────────

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar Lista de Compras</DialogTitle>
          <DialogDescription>
            Cole uma lista multilinha (WhatsApp, email, etc) e o sistema
            processará automaticamente cada linha.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* ── TEXTAREA ── */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Lista (texto bruto)</label>
            <textarea
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              onPaste={handlePaste}
              disabled={isImporting}
              placeholder={`Cole aqui sua lista:\n[ ] Maçã 2\n[ ] Leite\n🍊 Laranja 3\n• Detergente`}
              className="min-h-[200px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {/* ── PROGRESSO ── */}
          {isImporting && importProgress.total > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  Importando {importProgress.current} de {importProgress.total}
                </span>
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              </div>
              <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary transition-all"
                  style={{
                    width: `${(importProgress.current / importProgress.total) * 100}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* ── RESULTADO ── */}
          {lastResult && !isImporting && (
            <div
              className={`rounded-lg border p-3 space-y-2 ${
                lastResult.failed === 0
                  ? 'border-green-200 bg-green-50 dark:bg-green-950'
                  : 'border-yellow-200 bg-yellow-50 dark:bg-yellow-950'
              }`}
            >
              <div className="flex items-center gap-2">
                {lastResult.failed === 0 ? (
                  <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
                ) : (
                  <AlertCircle className="h-5 w-5 text-yellow-600 dark:text-yellow-400" />
                )}
                <span className="font-medium">
                  {lastResult.imported} item{lastResult.imported !== 1 ? 's' : ''}{' '}
                  importado{lastResult.imported !== 1 ? 's' : ''}
                </span>
              </div>

              {lastResult.failed > 0 && (
                <p className="text-sm text-yellow-700 dark:text-yellow-300">
                  {lastResult.failed} erro{lastResult.failed !== 1 ? 's' : ''} (verifique
                  o console)
                </p>
              )}

              {lastResult.skipped > 0 && (
                <p className="text-sm text-muted-foreground">
                  {lastResult.skipped} item{lastResult.skipped !== 1 ? 's' : ''} vazio
                  {lastResult.skipped !== 1 ? 's' : ''} ignorado
                  {lastResult.skipped !== 1 ? 's' : ''}
                </p>
              )}
            </div>
          )}

          {/* ── DICA ── */}
          {!isImporting && (
            <div className="rounded-lg bg-muted p-3 text-xs text-muted-foreground space-y-1">
              <p>
                💡 <strong>Dica:</strong> Você pode colar:
              </p>
              <ul className="ml-6 list-disc space-y-1">
                <li>Listas do WhatsApp com checkboxes</li>
                <li>Listas com emojis e símbolos</li>
                <li>Textos com quantidade e unidades (kg, g, ml)</li>
                <li>Qualquer formato multilinha de compras</li>
              </ul>
            </div>
          )}
        </div>

        {/* ── FOOTER / BUTTONS ── */}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={handleCancel}
            disabled={isImporting}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleImportClick}
            disabled={isImporting || !textInput.trim()}
          >
            {isImporting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Importando...
              </>
            ) : (
              'Importar'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
