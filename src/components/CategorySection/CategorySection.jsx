import styles from './CategorySection.module.css';
import ItemRow from '../ItemRow/ItemRow';

export default function CategorySection({ category, items, handlers, highlightedId }) {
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
            highlighted={it.id === highlightedId}
            {...handlers}
          />
        ))}
      </div>
    </section>
  );
}
