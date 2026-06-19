import { memo, useMemo } from 'react';
import styles from './CategorySection.module.css';
import ItemRow from '../ItemRow/ItemRow';
import type { Item, Category } from '@/types';

interface CategorySectionProps {
  category: Category;
  items: Item[];
  categories: Category[];
  highlightedId: string | null;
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
  highlightedId,
}: CategorySectionProps) => {
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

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
          <ItemRow
            key={it.id}
            item={it}
            categories={stableCategories}
            highlighted={it.id === highlightedId}
            {...handlers}
          />
        ))}
      </div>
    </section>
  );
};

const categoriesEqual = (
  prev: CategorySectionProps,
  next: CategorySectionProps
): boolean => {
  if (prev.category.id !== next.category.id) return false;
  if (prev.items.length !== next.items.length) return false;
  for (let i = 0; i < prev.items.length; i++) {
    if (prev.items[i].id !== next.items[i].id) return false;
  }
  if (prev.highlightedId !== next.highlightedId) return false;
  return prev.handlers === next.handlers;
};

const CategorySection = memo(CategorySectionComponent, categoriesEqual);
CategorySection.displayName = 'CategorySection';

export default CategorySection;
