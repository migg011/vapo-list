import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import Header from '../Header/Header';
import AddForm from '../AddForm/AddForm';
import { ImportButton } from '../ImportButton';
import CategorySection from '../CategorySection/CategorySection';
import BottomBar from '../BottomBar/BottomBar';
import EmptyState from '../EmptyState/EmptyState';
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
}

/**
 * Componente que renderiza a view principal (lista de compras).
 * Responsabilidade única: exibir header, formulário e lista.
 *
 * Remove ~90 linhas de JSX do ShoppingApp.
 */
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
}: ShoppingAppListViewProps) {
  return (
    <>
      <Header
        stats={list.stats}
        onMenuClick={onMenuClick}
        list={list}
      />

      <AddForm
        categories={list.categories}
        onAdd={onAdd}
        onAddCategory={onAddCategory}
      />

      {/* Import Button - Bulk Insert */}
      {onAddItem && (
        <div className="px-4 pt-2 pb-4 flex justify-end">
          <ImportButton
            onAddItem={onAddItem}
            onShowToast={onShowToast}
            size="sm"
            showLabel={true}
          />
        </div>
      )}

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
