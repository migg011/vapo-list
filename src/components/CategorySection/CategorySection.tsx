import styles from './CategorySection.module.css';
import ItemRow from '../ItemRow/ItemRow';
import type { Item, Category } from '../../types';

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
  };
}

export default function CategorySection({
  category,
  items,
  categories,
  handlers,
  highlightedId,
}: CategorySectionProps) {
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
            categories={categories}
            highlighted={it.id === highlightedId}
            {...handlers}
          />
        ))}
      </div>
    </section>
  );
}
