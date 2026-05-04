/**
 * useListImport.ts
 *
 * Hook responsável pela importação em massa de itens a partir de texto bruto.
 *
 * RESPONSABILIDADE:
 * - Recebe texto bruto (WhatsApp, email, etc)
 * - Chama parseList para transformar em items estruturados
 * - Itera com for...of + await (sem Promise.all) para criação sequencial
 * - Trata erros silenciosamente com logging
 * - Retorna resumo de importação (sucesso, falhas, ignoradas)
 *
 * NÃO FAZ:
 * - Não manipula UI de forma direta (componente responsável)
 * - Não chama showToast (callbacks para parent)
 * - Não acessa estado global além de necessário
 * - Não contém lógica de parsing (delegada ao parseList)
 *
 * FLUXO:
 * 1. Usuário cola texto no modal
 * 2. Clica "Importar"
 * 3. Hook recebe texto bruto
 * 4. parseList(text) → ParsedItem[]
 * 5. for...of + await addItem(item)
 * 6. Retorna: { imported: N, failed: M, skipped: K }
 */

import { useCallback, useState } from 'react';
import { parseList, type ParsedItem } from '@/lib/parseSimpleList';

// ============================================================================
// TIPOS
// ============================================================================

export interface ImportResult {
  imported: number;      // Items criados com sucesso
  failed: number;        // Items que falharam
  skipped: number;       // Items vazios/inválidos ignorados
  errors: ImportError[]; // Detalhes dos erros (para logging)
  totalProcessed: number; // imported + failed
  totalItems: number;    // Retornado do parseList
}

export interface ImportError {
  item: ParsedItem;
  index: number;
  error: string;
}

export interface UseListImportOptions {
  onSuccess?: (result: ImportResult) => void;
  onError?: (error: Error) => void;
  onProgress?: (current: number, total: number) => void;
}

// ============================================================================
// HOOK
// ============================================================================

/**
 * Hook para importação em massa de itens.
 *
 * @param addItem - Função para criar um item (async)
 * @param options - Callbacks e configurações
 * @returns { importFromText, isImporting, lastResult }
 */
export function useListImport(
  addItem: (item: Omit<ParsedItem, 'categoryId'> | ParsedItem) => Promise<void>,
  options?: UseListImportOptions
) {
  const { onSuccess, onError, onProgress } = options || {};

  const [isImporting, setIsImporting] = useState(false);
  const [lastResult, setLastResult] = useState<ImportResult | null>(null);

  /**
   * Importa itens a partir de texto bruto.
   *
   * ALGORITMO:
   * 1. Parse texto com parseList
   * 2. Valida se há items
   * 3. Itera sequencialmente com for...of + await
   * 4. Trata erros individuais sem interromper fluxo
   * 5. Retorna resumo
   *
   * SEQUENCIAL (não paralelo):
   * - Evita saturação do Firestore (escrita limitada por usuário/sessão)
   * - Permite rollback/retry se necessário
   * - Menos chance de race conditions
   * - Feedback mais previsível ao usuário
   */
  const importFromText = useCallback(
    async (rawText: string): Promise<ImportResult> => {
      const startTime = performance.now();
      setIsImporting(true);

      const result: ImportResult = {
        imported: 0,
        failed: 0,
        skipped: 0,
        errors: [],
        totalProcessed: 0,
        totalItems: 0,
      };

      try {
        // ────────────────────────────────────────────────────
        // STAGE 1: Parse
        // ────────────────────────────────────────────────────

        const parsedItems = parseList(rawText);
        result.totalItems = parsedItems.length;

        // Validação básica
        if (parsedItems.length === 0) {
          console.warn('[ImportList] Nenhum item detectado no texto');
          setLastResult(result);
          setIsImporting(false);
          return result;
        }

        console.info(
          `[ImportList] Parser retornou ${parsedItems.length} items`
        );

        // ────────────────────────────────────────────────────
        // STAGE 2: Iteração sequencial com tratamento de erro
        // ────────────────────────────────────────────────────

        for (let index = 0; index < parsedItems.length; index++) {
          const item = parsedItems[index];

          try {
            // Valida item antes de enviar
            if (!item.name || item.qty < 1) {
              console.debug(`[ImportList] Item ${index} ignorado (inválido)`);
              result.skipped++;
              continue;
            }

            // Progress callback
            onProgress?.(index + 1, parsedItems.length);

            // Chama addItem (async)
            // IMPORTANTE: await sequencial, não Promise.all
            await addItem(item);

            result.imported++;

            console.debug(
              `[ImportList] Item ${index} importado: "${item.name}" (qty: ${item.qty})`
            );
          } catch (err) {
            result.failed++;
            const errorMessage =
              err instanceof Error ? err.message : 'Erro desconhecido';
            result.errors.push({
              item,
              index,
              error: errorMessage,
            });

            console.error(
              `[ImportList] Erro ao importar item ${index}: ${errorMessage}`
            );
          }
        }

        // ────────────────────────────────────────────────────
        // STAGE 3: Finalização
        // ────────────────────────────────────────────────────

        result.totalProcessed = result.imported + result.failed;

        const elapsed = performance.now() - startTime;
        console.info(
          `[ImportList] Importação completa: ${result.imported} sucesso, ${result.failed} falhas, ${result.skipped} ignoradas (${elapsed.toFixed(0)}ms)`
        );

        setLastResult(result);
        onSuccess?.(result);

        return result;
      } catch (err) {
        const error =
          err instanceof Error ? err : new Error('Erro na importação');
        console.error('[ImportList] Erro fatal:', error);
        onError?.(error);
        throw error;
      } finally {
        setIsImporting(false);
      }
    },
    [addItem, onSuccess, onError, onProgress]
  );

  return {
    importFromText,
    isImporting,
    lastResult,
  };
}

// ============================================================================
// HELPER: Formata resultado para exibição
// ============================================================================

/**
 * Formata resultado de importação para exibição amigável.
 *
 * Uso:
 * ```
 * const formatted = formatImportResult(result);
 * showToast(formatted.message, formatted.type);
 * ```
 */
export function formatImportResult(result: ImportResult): {
  message: string;
  type: 'success' | 'warning' | 'error';
  details: string;
} {
  if (result.imported === 0 && result.failed === 0) {
    return {
      message: 'Nenhum item importado',
      type: 'warning',
      details: 'O texto não contém itens válidos',
    };
  }

  if (result.failed === 0) {
    return {
      message: `✅ ${result.imported} item${result.imported !== 1 ? 's' : ''} importado${result.imported !== 1 ? 's' : ''}`,
      type: 'success',
      details:
        result.skipped > 0
          ? `${result.skipped} item${result.skipped !== 1 ? 's' : ''} vazio${result.skipped !== 1 ? 's' : ''} ignorado${result.skipped !== 1 ? 's' : ''}`
          : '',
    };
  }

  // Há falhas
  const totalSuccessAndFail = result.imported + result.failed;
  const failureRate = ((result.failed / totalSuccessAndFail) * 100).toFixed(0);

  return {
    message: `⚠️ Importação parcial: ${result.imported} sucesso, ${result.failed} falha${result.failed !== 1 ? 's' : ''} (${failureRate}%)`,
    type: 'warning',
    details:
      result.skipped > 0
        ? `${result.skipped} item${result.skipped !== 1 ? 's' : ''} ignorado${result.skipped !== 1 ? 's' : ''}`
        : '',
  };
}

// ============================================================================
// HELPER: Log detalhado de erros (para debugging)
// ============================================================================

/**
 * Registra erros de importação para análise.
 *
 * Uso:
 * ```
 * logImportErrors(result.errors);
 * ```
 */
export function logImportErrors(errors: ImportError[]): void {
  if (errors.length === 0) return;

  console.group('[ImportList] Erros Detalhados:');
  for (const err of errors) {
    console.error(`Item ${err.index} (${err.item.name}): ${err.error}`);
  }
  console.groupEnd();
}
