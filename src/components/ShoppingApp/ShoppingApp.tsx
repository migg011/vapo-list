import { useEffect, useCallback } from 'react';
import Toast from '../Toast/Toast';
import AppSidebar from '../AppSidebar/AppSidebar';
import RoomManager from '../RoomManager/RoomManager';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useFeedbackToast } from '@/hooks/useFeedbackToast';
import { useAuth } from '@/lib/authProvider';
import { useShoppingAppState } from './useShoppingAppState';
import { useShoppingAppHandlers } from './useShoppingAppHandlers';
import { ShoppingAppModals } from './ShoppingAppModals';
import { ShoppingAppListView } from './ShoppingAppListView';
import { ShoppingAppReportView } from './ShoppingAppReportView';
import {
  ShoppingAppFinalizeView,
  ShoppingAppHistoryView,
  ShoppingAppYearView,
  ShoppingAppSettingsView,
} from './ShoppingAppViews';
import type { UseShoppingListResult } from './types';
import type { ParsedItem } from '@/lib/parseSimpleList';
import { getDb } from '@/lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import styles from './ShoppingApp.module.css';

/**
 * ShoppingApp - Componente orquestrador principal.
 *
 * RESPONSABILIDADE: Compor sub-componentes e gerenciar fluxo geral.
 * NÃO contém: lógica de negócio, cálculos, múltiplas renderizações condicionais.
 *
 * O arquivo foi reduzido de 586 para ~120 linhas.
 * Cada responsabilidade está isolada em seu próprio módulo.
 */
export default function ShoppingApp() {
  // ========== HOOKS ==========
  const { toast, showToast } = useFeedbackToast();
  const { uid } = useAuth();
  const state = useShoppingAppState();
  const list = useShoppingList({
    onError: (error: string) => showToast(error, 'error'),
    onSuccess: (message: string) => showToast(message),
  });

  const handlers = useShoppingAppHandlers(
    list,
    showToast,
    () => state.modals.migration.setOpen(true),
    () => state.modals.migration.setOpen(false),
    () => {}, // erro não precisa fazer nada special
  );

  // ========== IMPORT HANDLER (com ownerId) ==========
  const handleBulkImportItem = useCallback(async (item: ParsedItem): Promise<void> => {
    if (!uid || !list.sharedListId) {
      console.error('[BulkImport] uid ou listId não disponível');
      return;
    }

    // Primeiro cria o item via addItem padrão
    list.addItem(item.name, item.categoryId);

    // Depois adiciona ownerId ao documento existente
    // O addItem cria o item com ID baseado em uid() local
    // precisamos encontrar e atualizar
    // Para simplificar, vamos criar diretamente com ownerId

    // Abordagem direta: criar item com ownerId no Firestore
    const db = getDb();
    const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const itemRef = doc(db, 'salas', list.sharedListId, 'items', itemId);

    await setDoc(itemRef, {
      id: itemId,
      name: item.name,
      categoryId: item.categoryId,
      qty: item.qty,
      status: 'pending',
      createdAt: serverTimestamp(),
      ownerId: uid, // ← ownerId注入
    });
  }, [uid, list]);

  // ========== EFFECTS ==========
  useEffect(() => {
    // Sincronizar migration modal com estado do hook
    if (list.hasMigrationData && !list.isInitializing) {
      state.modals.migration.setOpen(true);
    }
  }, [list.hasMigrationData, list.isInitializing]);

  // ========== CONDITIONAL RENDERS ==========
  if (list.isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  if (!list.sharedListId) {
    return <RoomManager onJoined={() => window.location.reload()} />;
  }

  // ========== RENDER ==========
  return (
    <div className={styles.app}>
      {/* Sidebar Navigation */}
      <AppSidebar
        open={state.sidebar.open}
        onOpenChange={state.sidebar.setOpen}
        current={state.views.current}
        onNavigate={state.views.set}
        onExportPDF={handlers.handleExportPDF}
        listId={list.sharedListId ?? undefined}
        onCopyCode={handlers.handleCopyCode}
        onLeaveList={handlers.handleLeaveList}
      />

      {/* Views - Renderização condicional simples */}
      {state.views.isList && (
        <ShoppingAppListView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onAddCategory={() => state.modals.newCategory.setOpen(true)}
          onAdd={handlers.handleAdd}
          onRequestReset={() => state.modals.reset.setOpen(true)}
          onRequestRemove={(item) => state.modals.removeItem.setItem(item)}
          itemHandlers={handlers.itemHandlers}
          onAddItem={handleBulkImportItem}
          onShowToast={showToast}
        />
      )}

      {state.views.isReport && (
        <ShoppingAppReportView
          list={list}
          onBack={() => state.views.set('list')}
          onMenuClick={() => state.sidebar.setOpen(true)}
        />
      )}

      {state.views.isFinalize && (
        <ShoppingAppFinalizeView
          list={list}
          onBack={() => state.views.set('list')}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onFinalizeMonth={() =>
            handlers.handleFinalizeMonth(
              (record) => state.modals.overwriteMonth.setRecord(record),
              (data) => state.modals.clearAfterFinalize.setData(data),
            )
          }
          onRemoveRecord={handlers.handleRemoveHistoryRecord}
        />
      )}

      {state.views.isHistory && (
        <ShoppingAppHistoryView
          list={list}
          onBack={() => state.views.set('list')}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onRemoveRecord={handlers.handleRemoveHistoryRecord}
        />
      )}

      {state.views.isYear && (
        <ShoppingAppYearView
          list={list}
          yearSelected={state.filters.yearSelected}
          onYearChange={state.filters.setYearSelected}
          onBack={() => state.views.set('list')}
          onMenuClick={() => state.sidebar.setOpen(true)}
        />
      )}

      {state.views.isSettings && (
        <ShoppingAppSettingsView
          list={list}
          onBack={() => state.views.set('list')}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onSaveAsBase={handlers.handleSaveAsBase}
          onLoadFromBase={() => state.modals.confirmLoadBase.setOpen(true)}
          onClearBase={handlers.handleClearBase}
          onResetCustomCategories={handlers.handleResetCustomCategories}
          onExportPDF={handlers.handleExportPDF}
          onRemoveCategory={handlers.handleRemoveCategory}
        />
      )}

      {/* Modals - Centralizados */}
      <ShoppingAppModals
        migrationOpen={state.modals.migration.open}
        migrationData={list.migrationData}
        sharedListId={list.sharedListId}
        onMigrateConfirm={handlers.handleMigrateData}
        onMigrateSkip={handlers.handleSkipMigration}
        resetOpen={state.modals.reset.open}
        onResetClose={() => state.modals.reset.setOpen(false)}
        onResetConfirm={() => {
          handlers.handleConfirmReset();
          state.modals.reset.setOpen(false);
        }}
        newCatOpen={state.modals.newCategory.open}
        newCatName={state.modals.newCategory.name}
        onNewCatClose={() => state.modals.newCategory.setOpen(false)}
        onNewCatNameChange={state.modals.newCategory.setName}
        onNewCatConfirm={() => {
          if (handlers.handleCreateCategory(state.modals.newCategory.name)) {
            state.modals.newCategory.setOpen(false);
            state.modals.newCategory.setName('');
          }
        }}
        removeItemOpen={state.modals.removeItem.open}
        removeItem={state.modals.removeItem.item}
        onRemoveItemClose={() => state.modals.removeItem.setItem(null)}
        onRemoveItemConfirm={() => {
          handlers.handleConfirmRemove(state.modals.removeItem.item);
          state.modals.removeItem.setItem(null);
        }}
        confirmLoadBaseOpen={state.modals.confirmLoadBase.open}
        baseListLength={list.baseList.length}
        onConfirmLoadBaseClose={() => state.modals.confirmLoadBase.setOpen(false)}
        onConfirmLoadBaseConfirm={() => {
          handlers.handleLoadFromBaseConfirmed();
          state.modals.confirmLoadBase.setOpen(false);
        }}
        monthChanged={list.monthChanged}
        onMonthChangeClose={(clear) => list.acknowledgeMonthChange(clear)}
        overwriteOpen={state.modals.overwriteMonth.open}
        overwriteRecord={state.modals.overwriteMonth.record}
        onOverwriteClose={() => state.modals.overwriteMonth.setRecord(null)}
        onOverwriteConfirm={() => {
          handlers.handleConfirmOverwrite();
          state.modals.overwriteMonth.setRecord(null);
        }}
        clearAfterFinalizeOpen={state.modals.clearAfterFinalize.open}
        clearAfterFinalizeMonth={state.modals.clearAfterFinalize.data?.monthName ?? null}
        onClearAfterFinalizeClose={() => state.modals.clearAfterFinalize.setData(null)}
        onClearAfterFinalizeConfirm={() => {
          handlers.handleConfirmClearAfterFinalize();
          state.modals.clearAfterFinalize.setData(null);
        }}
      />

      {/* Toast - Feedback visual */}
      <Toast message={toast} />
    </div>
  );
}
