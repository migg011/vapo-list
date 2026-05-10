import React from 'react';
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
         className="group mx-4 mt-4 flex items-center gap-3 rounded-2xl bg-card px-4 py-3.5 text-left transition-all hover:-translate-y-px"
         style={{
           border: '1px solid hsl(var(--border))',
           boxShadow: 'var(--shadow-soft)',
         }}
       >
         <span
           className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
           style={{
             background: 'hsl(var(--primary-soft))',
             color: 'hsl(var(--primary-deep))',
           }}
         >
           <BarChart3 className="h-[18px] w-[18px]" strokeWidth={2.25} />
         </span>
         <span className="flex flex-1 flex-col">
           <span className="text-[10px] font-bold uppercase tracking-[0.6px] text-muted-foreground">
             Visão analítica
           </span>
           <span className="text-[14.5px] font-semibold text-foreground leading-tight mt-0.5">
             Relatório financeiro de {formatMonth()}
           </span>
         </span>
         <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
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