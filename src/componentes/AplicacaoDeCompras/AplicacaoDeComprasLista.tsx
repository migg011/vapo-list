import { useMemo } from 'react';
import { Skeleton } from '@/componentes/ui/skeleton';
import Cabecalho from '@/componentes/Cabecalho/Cabecalho';
import FormularioDeAdicao from '@/componentes/FormularioDeAdicao/FormularioDeAdicao';
import CategorySection from '@/componentes/SecaoDeCategorias/SecaoDeCategorias';
import EstadoVazio from '@/componentes/EstadoVazio/EstadoVazio';
import { PainelInicial } from '@/componentes/PainelInicial/PainelInicial';
import type { ResultadoDaListaDeCompras, ManipuladoresDoItem, SituacaoDeItemNoLote } from '@/componentes/AplicacaoDeCompras/tipos';
import type { EstimativaDaLista, EstimativaDoItem } from '@/servicos/analises/estimativaDaLista';
import { calcularProjetadoComEstimativa, selecionarAplicacoesDeEstimativa } from '@/servicos/analises/estimativaDaLista';
import type { ResultadoDaAdicao, Item, Categoria } from '@/tipos';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';
import type { SegmentoDeItem } from '@/biblioteca/detectarSegmentosDeItem';
import styles from '@/componentes/AplicacaoDeCompras/AplicacaoDeCompras.module.css';

interface PropsDaAplicacaoDeComprasLista {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onAddCategory: () => void;
  onAdd: (name: string, fallback: string) => Promise<ResultadoDaAdicao>;
  onRequestReset: () => void;
  onRequestClearAll: () => void;
  onRequestRemove: (item: Item) => void;
  itemHandlers: ManipuladoresDoItem;
  onAddItem?: (item: ItemAnalisado) => Promise<SituacaoDeItemNoLote>;
  onMultiDetect?: (segments: SegmentoDeItem[]) => void;
  onFinalizeClick?: () => void;
  onReportClick: () => void;
  onHistoryClick: () => void;
  onExportPDF: () => void;
  onOpenScanner: () => void;
  aguardandoLeituraDaNota?: boolean;
  hasRecurring?: boolean;
  recurringCount?: number;
  onShowRecurring?: () => void;
  nfcTotalValue?: number | null;
  reconcileVersion?: number;
  estimativa?: EstimativaDaLista;
  onAplicarEstimativas?: () => void;
}

export function AplicacaoDeComprasLista({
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
  aguardandoLeituraDaNota,
  hasRecurring,
  recurringCount,
  onShowRecurring,
  nfcTotalValue,
  reconcileVersion,
  estimativa,
  onAplicarEstimativas,
}: PropsDaAplicacaoDeComprasLista) {
  const estimativasPorItem = useMemo(() => {
    const mapa = new Map<string, EstimativaDoItem>();
    for (const item of estimativa?.itens ?? []) mapa.set(item.itemId, item);
    return mapa;
  }, [estimativa]);

  const projetadoComEstimativa = useMemo(
    () => calcularProjetadoComEstimativa({ itens: list.itens, estimativa }),
    [list.itens, estimativa],
  );

  const quantidadeAplicavel = useMemo(
    () => selecionarAplicacoesDeEstimativa({ itens: list.itens, estimativa }).length,
    [list.itens, estimativa],
  );

  return (
    <div>
      <Cabecalho
        stats={list.estatisticas}
        onMenuClick={onMenuClick}
        list={list}
      />

      <PainelInicial
        stats={list.estatisticas}
        onAddItem={onAddItem}
        onReportClick={onReportClick}
        onFinalizeClick={onFinalizeClick}
        onHistoryClick={onHistoryClick}
        onOpenScanner={onOpenScanner}
        aguardandoLeituraDaNota={aguardandoLeituraDaNota}
        nfcTotalValue={nfcTotalValue}
        reconcileVersion={reconcileVersion}
        projetadoComEstimativa={projetadoComEstimativa}
        onAplicarEstimativas={onAplicarEstimativas}
        quantidadeAplicavel={quantidadeAplicavel}
      />

      <div className="px-4 mt-3">
        <FormularioDeAdicao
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
              <EstadoVazio hasRecurring={hasRecurring} recurringCount={recurringCount} onShowRecurring={onShowRecurring} />
            ) : (
              list.itensPorCategoria.map(({ category, items }: { category: Categoria; items: Item[] }) => (
                <CategorySection
                  key={category.id}
                  category={category}
                  items={items}
                  categories={list.categorias}
                  handlers={itemHandlers}
                  idDestacado={list.idDestacado}
                  estimativas={estimativasPorItem}
                />
              ))
            )}
          </>
        )}
      </main>
    </div>
  );
}
