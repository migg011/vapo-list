import { memo, useMemo } from 'react';
import styles from './SecaoDeCategorias.module.css';
import LinhaDeItem from '@/componentes/LinhaDeItem/LinhaDeItem';
import type { Item, Categoria } from '@/tipos';

interface PropsDaSecaoDeCategorias {
  category: Categoria;
  items: Item[];
  categories: Categoria[];
  idDestacado: string | null;
  handlers: {
    onToggleBought: (id: string) => void;
    onToggleSkip: (id: string) => void;
    onUpdateQty: (id: string, delta: number) => void;
    onRemove: (id: string) => void;
    onRequestRemove: (item: Item) => void;
    onChangeCategory: (id: string, categoryId: string) => void;
    onUpdatePrice: (id: string, price: number | undefined) => void;
    onUpdateName: (id: string, newName: string) => void;
  };
}

const CategorySectionComponent = ({
  category,
  items,
  categories,
  handlers,
  idDestacado,
}: PropsDaSecaoDeCategorias) => {

  const stableCategories = useMemo(
    () => categories,
    [categories]
  );

  return (
    <section className={styles.section}>
      <div className={styles.head}>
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
  return prev.handlers === next.handlers;
};

const CategorySection = memo(CategorySectionComponent, categoriesEqual);
CategorySection.displayName = 'CategorySection';

export default CategorySection;
