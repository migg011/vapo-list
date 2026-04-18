import styles from './ItemRow.module.css';
import { ITEM_STATUS } from '../../constants/categories';
import type { Item, Category } from '../../types';

interface ItemRowProps {
  item: Item;
  highlighted?: boolean;
  categories: Category[];
  onToggleBought: (id: string) => void;
  onToggleSkip: (id: string) => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onRequestRemove?: (item: Item) => void;
  onChangeCategory: (id: string, categoryId: string) => void;
  onUpdatePrice: (id: string, price: number | undefined) => void;
}

export default function ItemRow({
  item,
  highlighted,
  categories,
  onToggleBought,
  onToggleSkip,
  onUpdateQty,
  onRemove,
  onRequestRemove,
  onChangeCategory,
  onUpdatePrice,
}: ItemRowProps) {
  const isBought = item.status === ITEM_STATUS.BOUGHT;
  const isSkip = item.status === ITEM_STATUS.SKIP;
  const stateClass = isBought ? styles.bought : isSkip ? styles.skip : '';

  const handleDecrement = () => {
    if (item.qty <= 1) {
      onRequestRemove?.(item);
      return;
    }
    onUpdateQty(item.id, -1);
  };

  return (
    <div
      className={`${styles.row} ${stateClass} ${highlighted ? styles.highlight : ''}`}
    >
      {/* Linha 1: checkbox + nome + qty + ações */}
      <div className={styles.mainLine}>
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

      {/* Linha 2: seletor de categoria + input de preço */}
      <div className={styles.subLine}>
        <label className={styles.catLabel}>
          <span className={styles.catIcon}>🏷</span>
          <select
            className={styles.catSelect}
            value={item.categoryId}
            onChange={(e) => onChangeCategory(item.id, e.target.value)}
            aria-label={`Categoria de ${item.name}`}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.priceLabel}>
          <span className={styles.priceCurrency}>R$</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            placeholder="0,00"
            className={styles.priceInput}
            value={item.price ?? ''}
            onChange={(e) => {
              const v = e.target.value;
              onUpdatePrice(item.id, v === '' ? undefined : Number(v));
            }}
            aria-label={`Preço unitário de ${item.name}`}
          />
        </label>
      </div>
    </div>
  );
}
