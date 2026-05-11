import React from 'react';
import FinancialReport from '../FinancialReport/FinancialReport';
import SecondaryHeader from '../Header/SecondaryHeader';
import type { UseShoppingListResult } from './types';
import styles from './ShoppingApp.module.css';

interface ShoppingAppReportViewProps {
  list: UseShoppingListResult;
  onBack: () => void;
}

export function ShoppingAppReportView({
  list,
  onBack,
}: ShoppingAppReportViewProps) {
  return (
    <div className={styles.secondaryContainer}>
      <SecondaryHeader
        title="Relatório Financeiro"
        onMenuClick={onBack}
        onCartClick={onBack}
      />
      <div className={styles.secondaryContent}>
        <FinancialReport
          stats={list.stats}
          categoryReports={list.categoryReports}
        />
      </div>
    </div>
  );
}