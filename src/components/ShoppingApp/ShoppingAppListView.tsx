import React, { useMemo } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import Header from '../Header/Header';
import AddForm from '../AddForm/AddForm';
import { ListActionBar } from '../ListActionBar/ListActionBar';
import { formatMonth } from '../../utils/formatting/dateUtils';
import CategorySection from '../CategorySection/CategorySection';
import BottomBar from '../BottomBar/BottomBar';
import EmptyState from '../EmptyState/EmptyState';
import { ChevronRight, BarChart3 } from 'lucide-react';
import type { UseShoppingListResult, ItemHandlers } from './types';
import type { AddItemResult, Item, Category } from '@/types';
import type { ParsedItem } from '@/lib/parseSimpleList';
import styles from './ShoppingApp.module.css';

interface ShoppingAppListViewProps {
  list: UseShoppingListResult;
  onMenuClick: () => void;
  onAddCategory: () => void;
  onAdd: (name: string, fallback: string) => AddItemResult;
  onRequestReset: () => void;
  onRequestRemove: (item: Item) => void;
  itemHandlers: ItemHandlers;
  onAddItem?: (item: ParsedItem) => Promise<void>;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'warning') => void;
  onFinalizeClick?: () => void;
  onReportClick: () => void;
}

export function ShoppingAppListView({
  list,
  onMenuClick,
  onAddCategory,
  onAdd,
  onRequestReset,
  onRequestRemove,
  itemHandlers,
  onAddItem,
  onShowToast,
  onFinalizeClick,
  onReportClick,
}: ShoppingAppListViewProps) {
  const currentMonthLabel = useMemo(() => formatMonth(list.currentMonth), [list.currentMonth]);

  return (
    <>
      <Header
        stats={list.stats}
        onMenuClick={onMenuClick}
        list={list}
      />

      <div className="px-4">
        <button
          type="button"
          onClick={onReportClick}
          className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-gradient-to-r from-emerald-50 to-emerald-100/70 dark:from-emerald-950/40 dark:to-emerald-900/20 border border-emerald-200/40 dark:border-emerald-800/40 shadow-sm transition-all duration-200 hover:from-emerald-100 hover:to-emerald-150/80"
        >
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 dark:bg-emerald-500/20 flex items-center justify-center">
              <BarChart3 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <span className="text-sm font-semibold text-emerald-800 dark:text-emerald-200 tracking-tight">
              Relatório de {currentMonthLabel}
            </span>
          </div>
          <ChevronRight className="h-4 w-4 text-emerald-500 dark:text-emerald-500" />
        </button>
      </div>

      <AddForm
        categories={list.categories}
        onAdd={onAdd}
        onAddCategory={onAddCategory}
      />

      <ListActionBar
        onAddItem={onAddItem}
        onShowToast={onShowToast}
        onFinalizeClick={onFinalizeClick}
      />

      <main className={styles.main}>
        {list.isLoading ? (
          <div className="space-y-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-4 w-full" />
            ))}
          </div>
        ) : (
          <>
            {list.itemsByCategory.length === 0 ? (
              <EmptyState />
            ) : (
              list.itemsByCategory.map(({ category, items }: { category: Category; items: Item[] }) => (
                <CategorySection
                  key={category.id}
                  category={category}
                  items={items}
                  categories={list.categories}
                  handlers={itemHandlers}
                  highlightedId={list.highlightedId}
                />
              ))
            )}
          </>
        )}
      </main>

      <BottomBar onReset={onRequestReset} />
    </>
  );
}