import { Skeleton } from '@/components/ui/skeleton';
import Header from '../Header/Header';
import AddForm from '../AddForm/AddForm';
import CategorySection from '../CategorySection/CategorySection';
import EmptyState from '../EmptyState/EmptyState';
import { HomeDashboard } from '../HomeDashboard/HomeDashboard';
import type { UseShoppingListResult, ItemHandlers } from './types';
import type { AddItemResult, Item, Category } from '@/types';
import type { ParsedItem } from '@/lib/parseSimpleList';
import type { ItemSegment } from '@/lib/detectItemSegments';
import styles from './ShoppingApp.module.css';

interface ShoppingAppListViewProps {
  list: UseShoppingListResult;
  onMenuClick: () => void;
  onAddCategory: () => void;
  onAdd: (name: string, fallback: string) => Promise<AddItemResult>;
  onRequestReset: () => void;
  onRequestClearAll: () => void;
  onRequestRemove: (item: Item) => void;
  itemHandlers: ItemHandlers;
  onAddItem?: (item: ParsedItem) => Promise<void>;
  onMultiDetect?: (segments: ItemSegment[]) => void;
  onFinalizeClick?: () => void;
  onReportClick: () => void;
  onHistoryClick: () => void;
  onExportPDF: () => void;
  onQRScan?: () => void;
  onBarcodeScan?: () => void;
  hasRecurring?: boolean;
  recurringCount?: number;
  onShowRecurring?: () => void;
  nfcTotalValue?: number | null;
  reconcileVersion?: number;
}

export function ShoppingAppListView({
  list,
  onMenuClick,
  onAddCategory,
  onAdd,
  itemHandlers,
  onAddItem,
  onMultiDetect,
  onFinalizeClick,
  onReportClick,
  onHistoryClick,
  onExportPDF,
  onQRScan,
  onBarcodeScan,
  hasRecurring,
  recurringCount,
  onShowRecurring,
  nfcTotalValue,
  reconcileVersion,
}: ShoppingAppListViewProps) {
  return (
    <div>
      <Header
        stats={list.stats}
        onMenuClick={onMenuClick}
        list={list}
      />

      <HomeDashboard
        stats={list.stats}
        onAddItem={onAddItem}
        onReportClick={onReportClick}
        onFinalizeClick={onFinalizeClick}
        onHistoryClick={onHistoryClick}
        onQRScan={onQRScan}
        onBarcodeScan={onBarcodeScan}
        nfcTotalValue={nfcTotalValue}
        reconcileVersion={reconcileVersion}
      />

      <div className="px-4 mt-3">
        <AddForm
          categories={list.categories}
          onAdd={onAdd}
          onAddParsed={onAddItem}
          onAddCategory={onAddCategory}
          onMultiDetect={onMultiDetect}
          history={list.history}
          sharedListId={list.sharedListId}
        />
      </div>

      <main className={styles.main}>
        {list.isLoading ? (
          <div className="space-y-4 p-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-4 w-full" />
            ))}
          </div>
        ) : (
          <>
            {list.itemsByCategory.length === 0 ? (
              <EmptyState hasRecurring={hasRecurring} recurringCount={recurringCount} onShowRecurring={onShowRecurring} />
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
    </div>
  );
}
