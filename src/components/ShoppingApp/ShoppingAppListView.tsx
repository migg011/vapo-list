import { Skeleton } from '@/components/ui/skeleton';
import Header from '../Header/Header';
import AddForm from '../AddForm/AddForm';
import CategorySection from '../CategorySection/CategorySection';
import EmptyState from '../EmptyState/EmptyState';
import { HomeDashboard } from '../HomeDashboard/HomeDashboard';
import type { ResultadoDaListaDeCompras, ItemHandlers } from './types';
import type { AddItemResult, Item, Category } from '@/types';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';
import type { SegmentoDeItem } from '@/biblioteca/detectarSegmentosDeItem';
import styles from './ShoppingApp.module.css';

interface ShoppingAppListViewProps {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onAddCategory: () => void;
  onAdd: (name: string, fallback: string) => Promise<AddItemResult>;
  onRequestReset: () => void;
  onRequestClearAll: () => void;
  onRequestRemove: (item: Item) => void;
  itemHandlers: ItemHandlers;
  onAddItem?: (item: ItemAnalisado) => Promise<void>;
  onMultiDetect?: (segments: SegmentoDeItem[]) => void;
  onFinalizeClick?: () => void;
  onReportClick: () => void;
  onHistoryClick: () => void;
  onExportPDF: () => void;
  onOpenScanner: () => void;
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
  onOpenScanner,
  hasRecurring,
  recurringCount,
  onShowRecurring,
  nfcTotalValue,
  reconcileVersion,
}: ShoppingAppListViewProps) {
  return (
    <div>
      <Header
        stats={list.estatisticas}
        onMenuClick={onMenuClick}
        list={list}
      />

      <HomeDashboard
        stats={list.estatisticas}
        onAddItem={onAddItem}
        onReportClick={onReportClick}
        onFinalizeClick={onFinalizeClick}
        onHistoryClick={onHistoryClick}
        onOpenScanner={onOpenScanner}
        nfcTotalValue={nfcTotalValue}
        reconcileVersion={reconcileVersion}
      />

      <div className="px-4 mt-3">
        <AddForm
          categories={list.categorias}
          onAdd={onAdd}
          onAddParsed={onAddItem}
          onAddCategory={onAddCategory}
          onMultiDetect={onMultiDetect}
          history={list.historico}
          idDaSala={list.idDaSala}
        />
      </div>

      <main className={styles.main}>
        {list.estaCarregando ? (
          <div className="space-y-4 p-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-4 w-full" />
            ))}
          </div>
        ) : (
          <>
            {list.itensPorCategoria.length === 0 ? (
              <EmptyState hasRecurring={hasRecurring} recurringCount={recurringCount} onShowRecurring={onShowRecurring} />
            ) : (
              list.itensPorCategoria.map(({ category, items }: { category: Category; items: Item[] }) => (
                <CategorySection
                  key={category.id}
                  category={category}
                  items={items}
                  categories={list.categorias}
                  handlers={itemHandlers}
                  idDestacado={list.idDestacado}
                />
              ))
            )}
          </>
        )}
      </main>
    </div>
  );
}
