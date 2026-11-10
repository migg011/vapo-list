import { useState } from 'react';
import type { Item, RegistroDoHistorico } from '@/tipos';

/**
 * Hook que centraliza TODO o estado de UI do AplicacaoDeCompras.
 * Responsabilidade única: gerenciar modals, views e seleções de usuário.
 * 
 *Este hook ELIMINA a dispersão de useState ao longo do componente.
 */
export type AppView = 'list' | 'report' | 'finalize' | 'year' | 'settings' | 'participantes';

export function useShoppingAppState() {
  // ========== VIEW STATE ==========
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState<AppView>('list');

  // ========== MODAL STATE ==========
  const [resetOpen, setResetOpen] = useState(false);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [removeTarget, setRemoveTarget] = useState<Item | null>(null);
  const [overwriteTarget, setOverwriteTarget] = useState<RegistroDoHistorico | null>(null);
  const [confirmClearAfterFinalize, setConfirmClearAfterFinalize] = useState<{ monthName: string } | null>(null);
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);

  // ========== FILTER STATE ==========
  const [yearSelected, setYearSelected] = useState<number>(new Date().getFullYear());

  // ========== GROUPED ACTIONS ==========
  const modals = {
    reset: { open: resetOpen, setOpen: setResetOpen },
    newCategory: { open: newCatOpen, setOpen: setNewCatOpen, name: newCatName, setName: setNewCatName },
    removerItem: { open: Boolean(removeTarget), item: removeTarget, setItem: setRemoveTarget },
    overwriteMonth: { open: Boolean(overwriteTarget), record: overwriteTarget, setRecord: setOverwriteTarget },
    clearAfterFinalize: { open: Boolean(confirmClearAfterFinalize), data: confirmClearAfterFinalize, setData: setConfirmClearAfterFinalize },
    migration: { open: migrationModalOpen, setOpen: setMigrationModalOpen },
    recurring: { open: recurringOpen, setOpen: setRecurringOpen },
  };

  const views = {
    current: view,
    set: setView,
    isList: view === 'list',
    isReport: view === 'report',
    isFinalize: view === 'finalize',
    isYear: view === 'year',
    isSettings: view === 'settings',
    estaEmParticipantes: view === 'participantes',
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
