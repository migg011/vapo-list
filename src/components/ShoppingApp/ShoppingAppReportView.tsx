import React from 'react';
import FinancialReport from '../FinancialReport/FinancialReport';
import SecondaryHeader from '../Header/SecondaryHeader';
import type { ResultadoDaListaDeCompras } from './types';
import styles from './ShoppingApp.module.css';

interface ShoppingAppReportViewProps {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onCartClick: () => void;
}

export function ShoppingAppReportView({
  list,
  onMenuClick,
  onCartClick,
}: ShoppingAppReportViewProps) {
  return (
    <div className={styles.secondaryContainer}>
      <SecondaryHeader
        title="Relatório Financeiro"
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
      />
      <div className={styles.secondaryContent}>
        <FinancialReport
          stats={list.estatisticas}
          relatoriosPorCategoria={list.relatoriosPorCategoria}
        />
      </div>
    </div>
  );
}