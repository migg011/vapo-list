import React from 'react';
import FinalizeMonthView from '../FinalizeMonthView/FinalizeMonthView';
import YearSummary from '../YearSummary/YearSummary';
import SettingsPanel from '../SettingsPanel/SettingsPanel';
import SecondaryHeader from '../Header/SecondaryHeader';
import type { ResultadoDaListaDeCompras } from './types';
import styles from './ShoppingApp.module.css';
import { STATUS_DO_ITEM } from '@/constants/categories';

interface ShoppingAppFinalizeViewProps {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onCartClick: () => void;
  onFinalizeMonth: (monthKey?: string) => void;
  onRemoveRecord: (id: string) => void;
}

export function ShoppingAppFinalizeView({
  list,
  onMenuClick,
  onCartClick,
  onFinalizeMonth,
  onRemoveRecord,
}: ShoppingAppFinalizeViewProps) {
  const pendingCount = list.itens.filter((it) => it.status === STATUS_DO_ITEM.PENDENTE).length;

  return (
    <div className={styles.secondaryContainer}>
      <SecondaryHeader
        title="Fechar Mês"
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
      />
      <div className={styles.secondaryContent}>
        <FinalizeMonthView
          history={list.historico}
          onFinalizeCurrentMonth={onFinalizeMonth}
          onRemoveRecord={onRemoveRecord}
          estaFinalizando={list.estaFinalizando}
          pendingCount={pendingCount}
        />
      </div>
    </div>
  );
}

interface ShoppingAppYearViewProps {
  list: ResultadoDaListaDeCompras;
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
  const yearSummary = list.obterResumoDoAno(yearSelected);
  const availableYears = Array.from(
    new Set(list.historico.map((h) => Number(h.id.slice(0, 4)))),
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
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onCartClick: () => void;
  onResetCustomCategories: () => void;
  onExportPDF: () => void;
  onRemoveCategory: (id: string) => void;
}

export function ShoppingAppSettingsView({
  list,
  onMenuClick,
  onCartClick,
  onResetCustomCategories,
  onExportPDF,
  onRemoveCategory,
}: ShoppingAppSettingsViewProps) {
  const categoriasCustomizadas = list.categorias.filter(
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
          itemsCount={list.itens.length}
          onResetPreferences={onResetCustomCategories}
          onExportPDF={onExportPDF}
          categories={categoriasCustomizadas}
          onRemoveCategory={onRemoveCategory}
        />
      </div>
    </div>
  );
}