import type { Item, Category } from '@/types';
import type { UseShoppingListResult, ShowToastFn } from './types';
import { exportShoppingListPDF } from '@/services/ExportService';

/**
 * Hook que encapsula todos os handlers de negócio.
 * Responsabilidade única: lógica de operações (add, remove, finalize, etc).
 * 
 * Recebe list (hook useShoppingList) e callbacks de feedback.
 * Retorna funções prontas para usar.
 */
export function useShoppingAppHandlers(
  list: UseShoppingListResult,
  showToast: ShowToastFn,
  onMigrateStart: () => void,
  onMigrateEnd: () => void,
  onMigrateError: () => void,
) {
  // ========== ADD ITEM ==========
  const handleAdd = (name: string, fallback: string) => {
    const r = list.addItem(name, fallback);
    if (r.kind === 'error') return r;

    if (r.kind === 'merged') {
      showToast(`Quantidade de "${r.item.name}" atualizada (${r.item.qty})`);
    } else if (r.kind === 'added') {
      const cat = list.categories.find((c: Category) => c.id === r.categoryId);
      const catName = cat?.name ?? r.categoryId;
      showToast(
        r.autoDetected
          ? `Adicionado em "${catName}" (auto)`
          : `Adicionado em "${catName}"`,
      );
    }
    return r;
  };

  // ========== RESET ==========
  const handleConfirmReset = () => {
    list.resetAll();
    showToast('Lista zerada');
  };

  // ========== CATEGORIES ==========
  const handleCreateCategory = (name: string) => {
    const id = list.addCategory(name);
    if (id) {
      showToast('Categoria criada');
      return true;
    }
    return false;
  };

  // ========== REMOVE ITEM ==========
  const handleConfirmRemove = (item: Item | null) => {
    if (item) {
      list.removeItem(item.id);
      showToast(`"${item.name}" removido`);
    }
  };

  // ========== EXPORT PDF ==========
  const handleExportPDF = () => {
    if (list.items.length === 0) {
      showToast('Adicione itens antes de exportar');
      return;
    }
    try {
      exportShoppingListPDF(list.items, list.categories);
      showToast('PDF gerado com sucesso');
    } catch {
      showToast('Erro ao gerar PDF');
    }
  };

  // ========== COPY CODE ==========
  const handleCopyCode = async () => {
    if (!list.sharedListId) return;
    try {
      await navigator.clipboard.writeText(list.sharedListId);
      showToast(`Código ${list.sharedListId} copiado`);
    } catch {
      showToast('Não foi possível copiar');
    }
  };

  // ========== LEAVE ROOM ==========
  const handleLeaveList = () => {
    list.leaveRoom();
    // View resetará automaticamente na renderização
  };

  // ========== BASE LIST ==========
  const handleSaveAsBase = () => {
    const n = list.saveAsBase();
    showToast(`Lista base salva (${n} ${n === 1 ? 'item' : 'itens'})`);
  };

  const handleLoadFromBaseConfirmed = () => {
    const n = list.loadFromBase();
    showToast(`${n} ${n === 1 ? 'item carregado' : 'itens carregados'} da base`);
  };

  const handleClearBase = () => {
    list.clearBase();
    showToast('Lista base limpa');
  };

  // ========== MONTH FINALIZATION ==========
  const handleFinalizeMonth = (onOverwrite: (record: import('@/types').HistoryRecord) => void, onSetClear: (data: { monthName: string }) => void) => {
    const r = list.finalizeCurrentMonth();
    if (r.kind === 'future') {
      showToast('Não é possível finalizar um mês futuro');
    } else if (r.kind === 'empty') {
      showToast('Adicione itens antes de finalizar o mês');
    } else if (r.kind === 'exists') {
      onOverwrite(r.record);
    } else if (r.kind === 'saved') {
      showToast(`Mês ${r.record.monthName} registrado no histórico`);
      onSetClear({ monthName: r.record.monthName });
    } else if (r.kind === 'overwritten') {
      showToast(`Mês ${r.record.monthName} sobrescrito`);
      onSetClear({ monthName: r.record.monthName });
    }
  };

  const handleConfirmOverwrite = () => {
    const r = list.finalizeCurrentMonth({ force: true });
    if (r.kind === 'overwritten') {
      showToast(`Mês ${r.record.monthName} sobrescrito`);
    }
  };

  const handleConfirmClearAfterFinalize = () => {
    list.clearAll();
    showToast('Lista limpa. Pronto para começar o novo mês!');
  };

  const handleRemoveHistoryRecord = (id: string) => {
    list.removeHistoryRecord(id);
    showToast('Registro removido');
  };

  // ========== SETTINGS ==========
  const handleResetCustomCategories = () => {
    list.resetCustomCategories();
    showToast('Categorias aprendidas resetadas');
  };

  const handleRemoveCategory = (id: string) => {
    list.removeCategory(id);
    showToast('Categoria removida');
  };

  // ========== MIGRATION ==========
  const handleMigrateData = async () => {
    onMigrateStart();
    try {
      await list.migrateLocalData();
      showToast('Dados migrados para a nuvem');
      onMigrateEnd();
    } catch {
      showToast('Erro na migração');
      onMigrateError();
    }
  };

  const handleSkipMigration = () => {
    list.skipMigration();
    onMigrateEnd();
  };

  // ========== ITEM HANDLERS (mapeados para itens) ==========
  const itemHandlers = {
    onToggleBought: list.toggleBought,
    onToggleSkip: list.toggleSkip,
    onUpdateQty: list.updateQty,
    onRemove: list.removeItem,
    onRequestRemove: (item: any) => {
      // Handler apenas abre o modal, não remove diretamente
      // A remoção efetiva acontece via handleConfirmRemove
    },
    onChangeCategory: list.setItemCategory,
    onUpdatePrice: list.updatePrice,
  };

  return {
    // Principais
    handleAdd,
    handleConfirmReset,
    handleCreateCategory,
    handleConfirmRemove,
    handleExportPDF,
    handleCopyCode,
    handleLeaveList,

    // Base list
    handleSaveAsBase,
    handleLoadFromBaseConfirmed,
    handleClearBase,

    // Month finalization
    handleFinalizeMonth,
    handleConfirmOverwrite,
    handleConfirmClearAfterFinalize,
    handleRemoveHistoryRecord,

    // Settings
    handleResetCustomCategories,
    handleRemoveCategory,

    // Migration
    handleMigrateData,
    handleSkipMigration,

    // Item handlers
    itemHandlers,
  };
}
