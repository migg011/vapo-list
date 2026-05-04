import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import Header from '../Header/Header';
import AddForm from '../AddForm/AddForm';
import CategorySection from '../CategorySection/CategorySection';
import BottomBar from '../BottomBar/BottomBar';
import EmptyState from '../EmptyState/EmptyState';
import styles from './ShoppingApp.module.css';

interface ShoppingAppListViewProps {
  list: any; // useShoppingList result
  onMenuClick: () => void;
  onAddCategory: () => void;
  onAdd: (name: string, fallback: string) => any;
  onRequestReset: () => void;
  onRequestRemove: (item: any) => void;
  itemHandlers: any;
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

      <main className={styles.main}>
        {list.isLoading ? (
          <div className="space-y-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} height={16} className="w-full" />
            ))}
          </div>
        ) : (
          <>
            {list.itemsByCategory.length === 0 ? (
              <EmptyState />
            ) : (
              list.itemsByCategory.map(({ category, items }: any) => (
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
