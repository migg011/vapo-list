import { memo, useMemo } from 'react';
import { Check, Minus } from 'lucide-react';
import styles from './SecaoDeCategorias.module.css';
import LinhaDeItem from '@/componentes/LinhaDeItem/LinhaDeItem';
import {
  descreverLoteDaCategoria,
} from '@/servicos/analises/loteDaCategoria';
import type { Item, Categoria } from '@/tipos';
import type { EstimativaDoItem } from '@/servicos/analises/estimativaDaLista';

interface PropsDaSecaoDeCategorias {
  category: Categoria;
  items: Item[];
  categories: Categoria[];
  idDestacado: string | null;
  estimativas?: ReadonlyMap<string, EstimativaDoItem>;
  handlers: {
    onToggleBought: (id: string) => void;
    onToggleSkip: (id: string) => void;
    onUpdateQty: (id: string, delta: number) => void;
    onRemove: (id: string) => void;
    onRequestRemove: (item: Item) => void;
    onChangeCategory: (id: string, categoryId: string) => void;
    onUpdatePrice: (id: string, price: number | undefined) => void;
    onUpdateName: (id: string, newName: string) => void;
    onAlternarCompradoDaCategoria: (categoryId: string) => Promise<void>;
  };
}

const CategorySectionComponent = ({
  category,
  items,
  categories,
  handlers,
  idDestacado,
  estimativas,
}: PropsDaSecaoDeCategorias) => {

  const stableCategories = useMemo(
    () => categories,
    [categories]
  );

  const situacaoDoLote = useMemo(() => descreverLoteDaCategoria(items), [items]);
  const loteVazio = situacaoDoLote === 'vazio';
  const ariaChecked = situacaoDoLote === 'comprado'
    ? true
    : situacaoDoLote === 'parcial'
      ? 'mixed'
      : false;

  return (
    <section className={styles.section}>
      <div className={styles.head}>
        <button
          type="button"
          role="checkbox"
          aria-checked={ariaChecked}
          aria-label={`Marcar ou desmarcar itens de ${category.name}`}
          data-estado={situacaoDoLote}
          disabled={loteVazio}
          onClick={() => void handlers.onAlternarCompradoDaCategoria(category.id)}
          className={styles.checkbox}
        >
          {situacaoDoLote === 'comprado' && <Check className="h-3 w-3" />}
          {situacaoDoLote === 'parcial' && <Minus className="h-3 w-3" />}
        </button>
        <span className={styles.dot} style={{ background: category.color }} />
        <span className={styles.name}>{category.name}</span>
        <span className={styles.count}>{items.length}</span>
      </div>
      <div className={styles.list}>
        {items.map((it) => (
          <LinhaDeItem
            key={it.id}
            item={it}
            categories={stableCategories}
            highlighted={it.id === idDestacado}
            estimativaItem={estimativas?.get(it.id)}
            {...handlers}
          />
        ))}
      </div>
    </section>
  );
};

const categoriesEqual = (
  prev: PropsDaSecaoDeCategorias,
  next: PropsDaSecaoDeCategorias
): boolean => {
  if (prev.category.id !== next.category.id) return false;
  if (prev.items.length !== next.items.length) return false;
  for (let i = 0; i < prev.items.length; i++) {
    if (prev.items[i] !== next.items[i]) return false;
  }
  // O destaque só muda pixels na seção que CONTÉM o id destacado (antes ou
  // depois da troca) — as demais vêem `highlighted=false` nos dois lados, e
  // o idDestacado muda a cada item adicionado. Sem esse recorte, o memo
  // desta seção quebrava para TODAS de uma vez a cada mudança do destaque.
  if (prev.idDestacado !== next.idDestacado) {
    const continhaAntes =
      prev.idDestacado !== null && prev.items.some((item) => item.id === prev.idDestacado);
    const contemDepois =
      next.idDestacado !== null && next.items.some((item) => item.id === next.idDestacado);
    if (continhaAntes || contemDepois) return false;
  }
  if (prev.estimativas !== next.estimativas) return false;
  return prev.handlers === next.handlers;
};

const CategorySection = memo(CategorySectionComponent, categoriesEqual);
CategorySection.displayName = 'CategorySection';

export default CategorySection;
