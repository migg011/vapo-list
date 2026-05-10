import React from 'react';
import SecondaryHeader from '../Header/SecondaryHeader';
import FinalizeMonthView from '../FinalizeMonthView/FinalizeMonthView';
import YearSummary from '../YearSummary/YearSummary';
import SettingsPanel from '../SettingsPanel/SettingsPanel';
import type { UseShoppingListResult } from './types';
import { useShoppingAppState } from './useShoppingAppState';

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
  const state = useShoppingAppState();

  return (
    <>
      <SecondaryHeader
        title="Finalizar Mês"
        onMenuClick={onMenuClick}
        onCartClick={onBack}
      />
      <FinalizeMonthView
        history={list.history}
        onFinalizeCurrentMonth={onFinalizeMonth}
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
        onMenuClick={onMenuClick}
        onCartClick={onBack}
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
        onMenuClick={onMenuClick}
        onCartClick={onBack}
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
