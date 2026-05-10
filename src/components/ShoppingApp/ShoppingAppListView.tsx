import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import Header from '../Header/Header';
import AddForm from '../AddForm/AddForm';
import { ListActionBar } from '../ListActionBar/ListActionBar';
import { formatMonth } from '../../utils/formatting/dateUtils';
import CategorySection from '../CategorySection/CategorySection';
import BottomBar from '../BottomBar/BottomBar';
import EmptyState from '../EmptyState/EmptyState';
import { ChevronRight } from 'lucide-react';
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
  return (
    <>
       <Header
         stats={list.stats}
         onMenuClick={onMenuClick}
         list={list}
       />

       <button
         type="button"
         onClick={onReportClick}
         className="mx-4 mt-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-muted/40 px-4 py-3 transition-colors hover:bg-emerald-50"
       >
         <span className="text-sm font-medium">
           Relatório financeiro de {formatMonth()}
         </span>
         <ChevronRight className="h-4 w-4 text-muted-foreground" />
       </button>

       <AddForm
         categories={list.categories}
         onAdd={onAdd}
         onAddCategory={onAddCategory}
       />

      {/* Action Bar com Importar e Fechar Mês */}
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