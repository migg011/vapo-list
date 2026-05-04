import React from 'react';
import SecondaryHeader from '../Header/SecondaryHeader';
import FinalizeMonthView from '../FinalizeMonthView/FinalizeMonthView';
import HistoryView from '../HistoryView/HistoryView';
import YearSummary from '../YearSummary/YearSummary';
import SettingsPanel from '../SettingsPanel/SettingsPanel';
import type { UseShoppingListResult } from './types';

interface ShoppingAppFinalizeViewProps {
  list: UseShoppingListResult;
  onBack: () => void;
  onMenuClick: () => void;
  onFinalizeMonth: () => void;
  onRemoveRecord: (id: string) => void;
}

export function ShoppingAppFinalizeView({
  list,
  onBack,
  onMenuClick,
  onFinalizeMonth,
  onRemoveRecord,
}: ShoppingAppFinalizeViewProps) {
  return (
    <>
      <SecondaryHeader
        title="Finalizar Mês"
        onBack={onBack}
        onMenuClick={onMenuClick}
      />
      <FinalizeMonthView
        history={list.history}
        onFinalizeCurrentMonth={onFinalizeMonth}
        onRemoveRecord={onRemoveRecord}
      />
    </>
  );
}

interface ShoppingAppHistoryViewProps {
  list: UseShoppingListResult;
  onBack: () => void;
  onMenuClick: () => void;
  onRemoveRecord: (id: string) => void;
}

export function ShoppingAppHistoryView({
  list,
  onBack,
  onMenuClick,
  onRemoveRecord,
}: ShoppingAppHistoryViewProps) {
  return (
    <>
      <SecondaryHeader
        title="Histórico"
        onBack={onBack}
        onMenuClick={onMenuClick}
      />
      <HistoryView
        history={list.history}
        onRemoveRecord={onRemoveRecord}
      />
    </>
  );
}

interface ShoppingAppYearViewProps {
  list: UseShoppingListResult;
  yearSelected: number;
  onYearChange: (year: number) => void;
  onBack: () => void;
  onMenuClick: () => void;
}

export function ShoppingAppYearView({
  list,
  yearSelected,
  onYearChange,
  onBack,
  onMenuClick,
}: ShoppingAppYearViewProps) {
  const yearSummary = list.getYearSummary(yearSelected);
  const availableYears = Array.from(
    new Set(list.history.map((h) => Number(h.id.slice(0, 4)))),
  ).sort((a, b) => b - a);
  const yearsForSelect = availableYears.length > 0 ? availableYears : [yearSelected];

  return (
    <>
      <SecondaryHeader
        title="Resumo Anual"
        onBack={onBack}
        onMenuClick={onMenuClick}
      />
      <YearSummary
        summary={yearSummary}
        availableYears={yearsForSelect}
        onChangeYear={onYearChange}
      />
    </>
  );
}

interface ShoppingAppSettingsViewProps {
  list: UseShoppingListResult;
  onBack: () => void;
  onMenuClick: () => void;
  onSaveAsBase: () => void;
  onLoadFromBase: () => void;
  onClearBase: () => void;
  onResetCustomCategories: () => void;
  onExportPDF: () => void;
  onRemoveCategory: (id: string) => void;
}

export function ShoppingAppSettingsView({
  list,
  onBack,
  onMenuClick,
  onSaveAsBase,
  onLoadFromBase,
  onClearBase,
  onResetCustomCategories,
  onExportPDF,
  onRemoveCategory,
}: ShoppingAppSettingsViewProps) {
  const customCategories = list.categories.filter(
    (c) =>
      ![
        'frutas',
        'verduras',
        'carnes',
        'bebidas',
        'limpeza',
        'higiene',
        'outros',
      ].includes(c.id),
  );

  return (
    <>
      <SecondaryHeader
        title="Configurações"
        onBack={onBack}
        onMenuClick={onMenuClick}
      />
      <SettingsPanel
        baseListCount={list.baseList.length}
        itemsCount={list.items.length}
        onSaveAsBase={onSaveAsBase}
        onLoadFromBase={onLoadFromBase}
        onClearBase={onClearBase}
        onResetPreferences={onResetCustomCategories}
        onExportPDF={onExportPDF}
        categories={customCategories}
        onRemoveCategory={onRemoveCategory}
      />
    </>
  );
}