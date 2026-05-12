import { useCallback } from 'react';
import AppSidebar from '../AppSidebar/AppSidebar';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useShoppingAppState } from './useShoppingAppState';
import { useShoppingAppHandlers } from './useShoppingAppHandlers';
import { ShoppingAppModals } from './ShoppingAppModals';
import { ShoppingAppListView } from './ShoppingAppListView';
import { ShoppingAppReportView } from './ShoppingAppReportView';
import {
  ShoppingAppFinalizeView,
  ShoppingAppYearView,
  ShoppingAppSettingsView,
} from './ShoppingAppViews';
import type { ParsedItem } from '@/lib/parseSimpleList';
import { getDb } from '@/lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import styles from './ShoppingApp.module.css';

export default function ShoppingApp() {
  const state = useShoppingAppState();
  const list = useShoppingList({});

  const handlers = useShoppingAppHandlers(list);

  const handleBulkImportItem = useCallback(async (item: ParsedItem): Promise<void> => {
    if (!list.sharedListId || list.isLocalMode) return;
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
    });
  }, [list]);

  const handleSyncClick = useCallback(async () => {
    try {
      await list.enableSync();
    } catch {
      // Silencioso — modo local continua funcionando
    }
  }, [list]);

  if (list.isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  return (
    <div className={styles.app}>
      <AppSidebar
        open={state.sidebar.open}
        onOpenChange={state.sidebar.setOpen}
        current={state.views.current}
        onNavigate={state.views.set}
        onExportPDF={handlers.handleExportPDF}
        listId={list.sharedListId ?? undefined}
        onCopyCode={handlers.handleCopyCode}
        onLeaveList={handlers.handleLeaveList}
        isLocalMode={list.isLocalMode}
        onSyncClick={handleSyncClick}
        isMigrating={list.isMigrating}
      />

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
          onFinalizeClick={() => state.views.set('finalize')}
          onReportClick={() => state.views.set('report')}
        />
      )}

      {state.views.isReport && (
        <ShoppingAppReportView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
        />
      )}

      {state.views.isFinalize && (
        <ShoppingAppFinalizeView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          onFinalizeMonth={() =>
            handlers.handleFinalizeMonth(
              (record) => state.modals.overwriteMonth.setRecord(record),
              (data) => state.modals.clearAfterFinalize.setData(data),
            )
          }
          onRemoveRecord={handlers.handleRemoveHistoryRecord}
        />
      )}

      {state.views.isYear && (
        <ShoppingAppYearView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          yearSelected={state.filters.yearSelected}
          onYearChange={state.filters.setYearSelected}
        />
      )}

      {state.views.isSettings && (
        <ShoppingAppSettingsView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          onSaveAsBase={handlers.handleSaveAsBase}
          onLoadFromBase={() => state.modals.confirmLoadBase.setOpen(true)}
          onClearBase={handlers.handleClearBase}
          onResetCustomCategories={handlers.handleResetCustomCategories}
          onExportPDF={handlers.handleExportPDF}
          onRemoveCategory={handlers.handleRemoveCategory}
        />
      )}

      <ShoppingAppModals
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
    </div>
  );
}