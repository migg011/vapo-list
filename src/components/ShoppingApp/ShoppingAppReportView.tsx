import React from 'react';
import SecondaryHeader from '../Header/SecondaryHeader';
import FinancialReport from '../FinancialReport/FinancialReport';
import type { UseShoppingListResult } from './types';

interface ShoppingAppReportViewProps {
  list: UseShoppingListResult;
  onBack: () => void;
  onMenuClick: () => void;
}

export function ShoppingAppReportView({
  list,
  onBack,
  onMenuClick,
}: ShoppingAppReportViewProps) {
  return (
    <>
      <SecondaryHeader
        title="Relatório Financeiro"
        onBack={onBack}
        onMenuClick={onMenuClick}
      />
      <FinancialReport
        stats={list.stats}
        categoryReports={list.categoryReports}
      />
    </>
  );
}
