import React from 'react';
import FinalizeMonthView from '../FinalizeMonthView/FinalizeMonthView';
import YearSummary from '../YearSummary/YearSummary';
import SettingsPanel from '../SettingsPanel/SettingsPanel';
import SecondaryHeader from '../Header/SecondaryHeader';
import type { UseShoppingListResult } from './types';
import styles from './ShoppingApp.module.css';

interface SecondaryViewProps {
  list: UseShoppingListResult;
  onBack: () => void;
}

interface ShoppingAppFinalizeViewProps extends SecondaryViewProps {
  onFinalizeMonth: () => void;
  onRemoveRecord: (id: string) => void;
}

export function ShoppingAppFinalizeView({
  list,
  onBack,
  onFinalizeMonth,
  onRemoveRecord,
}: ShoppingAppFinalizeViewProps) {
  return (
    <div className={styles.secondaryContainer}>
      <SecondaryHeader
        title="Fechar Mês"
        onMenuClick={onBack}
        onCartClick={onBack}
      />
      <div className={styles.secondaryContent}>
        <FinalizeMonthView
          history={list.history}
          onFinalizeCurrentMonth={onFinalizeMonth}
          onRemoveRecord={onRemoveRecord}
        />
      </div>
    </div>
  );
}

interface ShoppingAppYearViewProps extends SecondaryViewProps {
  yearSelected: number;
  onYearChange: (year: number) => void;
}

export function ShoppingAppYearView({
  list,
  onBack,
  yearSelected,
  onYearChange,
}: ShoppingAppYearViewProps) {
  const yearSummary = list.getYearSummary(yearSelected);
  const availableYears = Array.from(
    new Set(list.history.map((h) => Number(h.id.slice(0, 4)))),
  ).sort((a, b) => b - a);
  const yearsForSelect = availableYears.length > 0 ? availableYears : [yearSelected];

  return (
    <div className={styles.secondaryContainer}>
      <SecondaryHeader
        title="Resumo Anual"
        onMenuClick={onBack}
        onCartClick={onBack}
      />
      <div className={styles.secondaryContent}>
        <YearSummary
          summary={yearSummary}
          availableYears={yearsForSelect}
          onChangeYear={onYearChange}
        />
      </div>
    </div>
  );
}

interface ShoppingAppSettingsViewProps extends SecondaryViewProps {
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
    <div className={styles.secondaryContainer}>
      <SecondaryHeader
        title="Configurações"
        onMenuClick={onBack}
        onCartClick={onBack}
      />
      <div className={styles.secondaryContent}>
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
      </div>
    </div>
  );
}