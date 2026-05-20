import React from 'react';
import FinalizeMonthView from '../FinalizeMonthView/FinalizeMonthView';
import YearSummary from '../YearSummary/YearSummary';
import SettingsPanel from '../SettingsPanel/SettingsPanel';
import SecondaryHeader from '../Header/SecondaryHeader';
import type { UseShoppingListResult } from './types';
import styles from './ShoppingApp.module.css';
import { ITEM_STATUS } from '@/constants/categories';

interface SecondaryViewProps {
  list: UseShoppingListResult;
  onMenuClick: () => void;
  onCartClick: () => void;
}

interface ShoppingAppFinalizeViewProps {
  list: UseShoppingListResult;
  onMenuClick: () => void;
  onCartClick: () => void;
  onFinalizeMonth: () => void;
  onRemoveRecord: (id: string) => void;
}

export function ShoppingAppFinalizeView({
  list,
  onMenuClick,
  onCartClick,
  onFinalizeMonth,
  onRemoveRecord,
}: ShoppingAppFinalizeViewProps) {
  const pendingCount = list.items.filter((it) => it.status === ITEM_STATUS.PENDING).length;

  return (
    <div className={styles.secondaryContainer}>
      <SecondaryHeader
        title="Fechar Mês"
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
      />
      <div className={styles.secondaryContent}>
        <FinalizeMonthView
          history={list.history}
          onFinalizeCurrentMonth={onFinalizeMonth}
          onRemoveRecord={onRemoveRecord}
          isFinalizing={list.isFinalizing}
          pendingCount={pendingCount}
        />
      </div>
    </div>
  );
}

interface ShoppingAppYearViewProps {
  list: UseShoppingListResult;
  onMenuClick: () => void;
  onCartClick: () => void;
  yearSelected: number;
  onYearChange: (year: number) => void;
}

export function ShoppingAppYearView({
  list,
  onMenuClick,
  onCartClick,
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
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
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

interface ShoppingAppSettingsViewProps {
  list: UseShoppingListResult;
  onMenuClick: () => void;
  onCartClick: () => void;
  onSaveAsBase: () => void;
  onLoadFromBase: () => void;
  onClearBase: () => void;
  onResetCustomCategories: () => void;
  onExportPDF: () => void;
  onRemoveCategory: (id: string) => void;
}

export function ShoppingAppSettingsView({
  list,
  onMenuClick,
  onCartClick,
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
        'hortifruti',
        'laticinios',
        'mercearia',
        'limpeza',
        'higiene',
        'bebidas',
        'outros',
      ].includes(c.id),
  );

  return (
    <div className={styles.secondaryContainer}>
      <SecondaryHeader
        title="Configurações"
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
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