import { useCallback, useMemo } from 'react';
import type { Item, Category } from '@/types';
import type { UseShoppingListResult } from './types';
import { exportarListaDeComprasEmPdf } from '@/services/analises/exportacao';
import { useFeedback } from '@/hooks/ui/useFeedback';

export function useShoppingAppHandlers(list: UseShoppingListResult) {
  const { showSuccess, showError, showInfo } = useFeedback();

  const handleAdd = async (name: string, fallback: string, qty?: number) => {
    const r = await list.addItem(name, fallback, qty);
    if (r.kind === 'error') return r;

    if (r.kind === 'merged') {
      showSuccess(`+1 ${r.item.name}`);
    } else if (r.kind === 'added') {
      const cat = list.categories.find((c: Category) => c.id === r.categoryId);
      const catName = cat?.name ?? r.categoryId;
      showSuccess(`${r.item.name} adicionado em ${catName}`);
    }
    return r;
  };

  const handleConfirmReset = async () => {
    await list.resetAll();
    showSuccess('Lista zerada');
  };

  const handleCreateCategory = (name: string) => {
    const id = list.addCategory(name);
    if (id) {
      showSuccess('Categoria criada');
      return true;
    }
    return false;
  };

  const handleConfirmRemove = (item: Item | null) => {
    if (item) {
      list.removeItem(item.id);
      showSuccess(`${item.name} removido`);
    }
  };

  const handleExportPDF = () => {
    if (list.items.length === 0) {
      showInfo('Adicione itens antes de exportar');
      return;
    }
    try {
      exportarListaDeComprasEmPdf(list.items, list.categories);
      showSuccess('PDF gerado');
    } catch {
      showError('Erro ao gerar PDF');
    }
  };

  const handleCopyCode = async () => {
    if (!list.sharedListId) return;
    try {
      await navigator.clipboard.writeText(list.sharedListId);
      showSuccess(`Código ${list.sharedListId} copiado`);
    } catch {
      showError('Não foi possível copiar');
    }
  };

  const handleFinalizeMonth = async (
    onOverwrite: (record: import('@/types').HistoryRecord) => void,
    onSetClear: (data: { monthName: string }) => void,
    monthKey?: string,
  ) => {
    const r = await list.finalizeCurrentMonth({ monthKey });
    if (r.kind === 'future') {
      showInfo('Não é possível finalizar um mês futuro');
    } else if (r.kind === 'empty') {
      showInfo('Adicione itens antes de finalizar');
    } else if (r.kind === 'pending_items') {
      showError(`Marque ${r.pendingCount} ${r.pendingCount === 1 ? 'item como comprado' : 'itens como comprados'} antes de fechar o mês`);
    } else if (r.kind === 'exists') {
      onOverwrite(r.record);
    } else if (r.kind === 'saved') {
      onSetClear({ monthName: r.record.monthName });
    } else if (r.kind === 'overwritten') {
      onSetClear({ monthName: r.record.monthName });
    } else if (r.kind === 'error') {
      // Error toast already shown by useHistoryManagement
    }
  };

  const handleConfirmOverwrite = async () => {
    const r = await list.finalizeCurrentMonth({ force: true });
    if (r.kind === 'overwritten') {
      showSuccess(`${r.record.monthName} sobrescrito`);
    } else if (r.kind === 'error') {
      // Error toast already shown
    }
  };

  const handleConfirmClearAfterFinalize = async () => {
    await list.clearAll();
    showSuccess('Lista limpa para o novo mês');
  };

  const handleRemoveHistoryRecord = (_id: string) => {
    list.removeHistoryRecord(_id);
    showSuccess('Registro removido');
  };

  const handleResetCustomCategories = () => {
    list.resetCustomCategories();
    list.resetPreferences();
    showSuccess('Preferências de categoria resetadas');
  };

  const handleRemoveCategory = (id: string) => {
    list.removeCategory(id);
    showSuccess('Categoria removida');
  };

  const onRequestRemove = useCallback(() => {}, []);

  const itemHandlers = useMemo(() => ({
    onToggleBought: list.toggleBought,
    onToggleSkip: list.toggleSkip,
    onUpdateQty: list.updateQty,
    onRemove: list.removeItem,
    onRequestRemove,
    onChangeCategory: list.setItemCategory,
    onUpdatePrice: list.updatePrice,
    onUpdateName: list.updateItemName,
  }), [
    list.toggleBought,
    list.toggleSkip,
    list.updateQty,
    list.removeItem,
    list.setItemCategory,
    list.updatePrice,
    list.updateItemName,
    onRequestRemove,
  ]);

  return {
    handleAdd,
    handleConfirmReset,
    handleCreateCategory,
    handleConfirmRemove,
    handleExportPDF,
    handleCopyCode,
    handleFinalizeMonth,
    handleConfirmOverwrite,
    handleConfirmClearAfterFinalize,
    handleRemoveHistoryRecord,
    handleResetCustomCategories,
    handleRemoveCategory,
    itemHandlers,
  };
}
