import { useState } from 'react';
import type { Item, HistoryRecord } from '@/types';
import type { SidebarView } from '../AppSidebar/AppSidebar';

/**
 * Hook que centraliza TODO o estado de UI do ShoppingApp.
 * Responsabilidade única: gerenciar modals, views e seleções de usuário.
 * 
 * Este hook ELIMINA a dispersão de useState ao longo do componente.
 */
export function useShoppingAppState() {
  // ========== VIEW STATE ==========
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState<SidebarView>('list');

  // ========== MODAL STATE ==========
  const [resetOpen, setResetOpen] = useState(false);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [removeTarget, setRemoveTarget] = useState<Item | null>(null);
  const [confirmLoadBase, setConfirmLoadBase] = useState(false);
  const [overwriteTarget, setOverwriteTarget] = useState<HistoryRecord | null>(null);
  const [confirmClearAfterFinalize, setConfirmClearAfterFinalize] = useState<{ monthName: string } | null>(null);
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);

  // ========== FILTER STATE ==========
  const [yearSelected, setYearSelected] = useState<number>(new Date().getFullYear());

  // ========== GROUPED ACTIONS ==========
  const modals = {
    reset: { open: resetOpen, setOpen: setResetOpen },
    newCategory: { open: newCatOpen, setOpen: setNewCatOpen, name: newCatName, setName: setNewCatName },
    removeItem: { open: Boolean(removeTarget), item: removeTarget, setItem: setRemoveTarget },
    confirmLoadBase: { open: confirmLoadBase, setOpen: setConfirmLoadBase },
    overwriteMonth: { open: Boolean(overwriteTarget), record: overwriteTarget, setRecord: setOverwriteTarget },
    clearAfterFinalize: { open: Boolean(confirmClearAfterFinalize), data: confirmClearAfterFinalize, setData: setConfirmClearAfterFinalize },
    migration: { open: migrationModalOpen, setOpen: setMigrationModalOpen },
  };

  const views = {
    current: view,
    set: setView,
    isList: view === 'list',
    isReport: view === 'report',
    isFinalize: view === 'finalize',
    isHistory: view === 'history',
    isYear: view === 'year',
    isSettings: view === 'settings',
  };

  const sidebar = {
    open: sidebarOpen,
    setOpen: setSidebarOpen,
  };

  const filters = {
    yearSelected,
    setYearSelected,
  };

  return {
    modals,
    views,
    sidebar,
    filters,
  };
}
