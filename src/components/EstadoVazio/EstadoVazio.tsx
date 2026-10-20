import { ShoppingBag, RotateCcw } from 'lucide-react';
import styles from './EstadoVazio.module.css';

interface PropsDoEstadoVazio {
  hasRecurring?: boolean;
  recurringCount?: number;
  onShowRecurring?: () => void;
}

export default function EstadoVazio({ hasRecurring, recurringCount, onShowRecurring }: PropsDoEstadoVazio) {
  return (
    <div className={styles.empty}>
      <div className={styles.iconWrap} aria-hidden>
        <ShoppingBag className={styles.icon} strokeWidth={1.25} />
      </div>
      <div className={styles.title}>Sua lista está vazia</div>
      {hasRecurring && onShowRecurring ? (
        <div className={styles.sub}>
          Planejando o mercado?{recurringCount ? ` Sugerimos os ${recurringCount} itens que você mais compra.` : ""}
        </div>
      ) : (
        <div className={styles.sub}>
          Adicione itens para começar suas compras.
        </div>
      )}
      {hasRecurring && onShowRecurring && (
        <button
          type="button"
          onClick={onShowRecurring}
          className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-medium hover:bg-primary/20 transition-colors"
        >
          <RotateCcw className="h-4 w-4" />
          Ver Sugestões
        </button>
      )}
    </div>
  );
}