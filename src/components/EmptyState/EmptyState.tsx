import { ShoppingBag, RotateCcw } from 'lucide-react';
import styles from './EmptyState.module.css';

interface EmptyStateProps {
  hasRecurring?: boolean;
  onShowRecurring?: () => void;
}

export default function EmptyState({ hasRecurring, onShowRecurring }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <div className={styles.iconWrap} aria-hidden>
        <ShoppingBag className={styles.icon} strokeWidth={1.25} />
      </div>
      <div className={styles.title}>Sua lista está vazia</div>
      <div className={styles.sub}>
        Adicione itens para começar suas compras.
      </div>
      {hasRecurring && onShowRecurring && (
        <button
          type="button"
          onClick={onShowRecurring}
          className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-medium hover:bg-primary/20 transition-colors"
        >
          <RotateCcw className="h-4 w-4" />
          Usar minha cesta recorrente
        </button>
      )}
    </div>
  );
}