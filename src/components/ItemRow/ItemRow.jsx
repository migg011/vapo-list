import styles from './ItemRow.module.css';
import { ITEM_STATUS } from '../../constants/categories';

export default function ItemRow({
  item,
  highlighted,
  onToggleBought,
  onToggleSkip,
  onUpdateQty,
  onRemove,
  onRequestRemove,
}) {
  const isBought = item.status === ITEM_STATUS.BOUGHT;
  const isSkip = item.status === ITEM_STATUS.SKIP;
  const stateClass = isBought ? styles.bought : isSkip ? styles.skip : '';

  const handleDecrement = () => {
    if (item.qty <= 1) {
      // pede confirmação para remover
      onRequestRemove?.(item);
      return;
    }
    onUpdateQty(item.id, -1);
  };

  return (
    <div
      className={`${styles.row} ${stateClass} ${highlighted ? styles.highlight : ''}`}
    >
      <label className={styles.cbWrap}>
        <input
          type="checkbox"
          checked={isBought}
          disabled={isSkip}
          onChange={() => onToggleBought(item.id)}
          aria-label={`Marcar ${item.name} como comprado`}
        />
        <span className={styles.cbBox} />
      </label>

      <span className={styles.name}>{item.name}</span>

      {isSkip && <span className={styles.skipBadge}>Pular</span>}

      <div className={styles.qty}>
        <button
          type="button"
          onClick={handleDecrement}
          aria-label={item.qty <= 1 ? 'Remover item' : 'Diminuir quantidade'}
        >
          −
        </button>
        <span>{item.qty}</span>
        <button
          type="button"
          onClick={() => onUpdateQty(item.id, +1)}
          aria-label="Aumentar quantidade"
        >
          +
        </button>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.actBtn} ${styles.skipAct} ${isSkip ? styles.on : ''}`}
          onClick={() => onToggleSkip(item.id)}
          aria-label={isSkip ? 'Voltar item' : 'Pular item'}
          title="Pular este mês"
        >
          ⤼
        </button>
        <button
          type="button"
          className={`${styles.actBtn} ${styles.delAct}`}
          onClick={() => onRemove(item.id)}
          aria-label={`Remover ${item.name}`}
        >
          🗑
        </button>
      </div>
    </div>
  );
}
