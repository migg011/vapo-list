import { ShoppingBag } from 'lucide-react';
import styles from './EmptyState.module.css';

export default function EmptyState() {
  return (
    <div className={styles.empty}>
      <div className={styles.iconWrap} aria-hidden>
        <ShoppingBag className={styles.icon} strokeWidth={1.25} />
      </div>
      <div className={styles.title}>Sua lista está vazia</div>
      <div className={styles.sub}>
        Adicione itens para começar suas compras.
      </div>
    </div>
  );
}