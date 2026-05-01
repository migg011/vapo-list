import { ShoppingBag } from 'lucide-react';
import styles from './EmptyState.module.css';

export default function EmptyState() {
  return (
    <div className={styles.empty}>
      <div className={styles.iconWrap} aria-hidden>
        <ShoppingBag className={styles.icon} strokeWidth={1.25} />
      </div>
      <div className={styles.title}>Nada por aqui… ainda.</div>
      <div className={styles.sub}>
        Sua próxima compra começa aqui.
        <br />
        Adicione um item — a categoria é detectada automaticamente.
      </div>
    </div>
  );
}
