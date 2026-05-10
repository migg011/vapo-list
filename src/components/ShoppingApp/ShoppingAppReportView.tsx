import React from 'react';
import SecondaryHeader from '../Header/SecondaryHeader';
import FinancialReport from '../FinancialReport/FinancialReport';
import { useShoppingAppState } from './useShoppingAppState';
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
  const state = useShoppingAppState();

  return (
    <>
      <SecondaryHeader
        title="Relatório Financeiro"
        onMenuClick={onMenuClick}
        onCartClick={onBack}
      />
      <FinancialReport
        stats={list.stats}
        categoryReports={list.categoryReports}
      />
    </>
  );
}
