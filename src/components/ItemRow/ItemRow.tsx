import { memo, useState } from 'react';
import { CircleCheckBig, Circle, Trash2, SkipForward, Tag, Minus, Plus, ChevronDown } from 'lucide-react';
import styles from './ItemRow.module.css';
import { ITEM_STATUS } from '@/constants/categories';
import { formatBRL } from '@/utils/formatting/formatCurrency';
import { MAX_PRICE } from '@/utils/validation/validateItemName';
import type { Item, Category } from '@/types';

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

interface ItemRowComponentProps extends ItemRowProps {
  forwardedRef?: React.Ref<HTMLDivElement>;
}

function ItemRowComponent({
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
  forwardedRef,
}: ItemRowComponentProps) {
  const isBought = item.status === ITEM_STATUS.BOUGHT;
  const isSkip = item.status === ITEM_STATUS.SKIP;
  const stateClass = isBought ? styles.bought : isSkip ? styles.skip : '';
  const [expanded, setExpanded] = useState(false);

  const handleDecrement = () => {
    if (item.qty <= 1) {
      onRequestRemove?.(item);
      return;
    }
    onUpdateQty(item.id, -1);
  };

  const safePrice = typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0 && item.price <= MAX_PRICE
    ? item.price : null;
  const safeQty = typeof item.qty === 'number' && Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 1;
  const itemTotalPrice = typeof item.totalPrice === 'number' && Number.isFinite(item.totalPrice) && item.totalPrice >= 0
    ? item.totalPrice : null;
  const totalPrice = itemTotalPrice ?? (safePrice ? safePrice * safeQty : null);
  const safeTotalPrice = totalPrice !== null && Number.isFinite(totalPrice) ? totalPrice : null;

  if (import.meta.env.DEV && itemTotalPrice !== null && safePrice !== null) {
    const recomputed = safePrice * safeQty;
    if (Math.abs(recomputed - itemTotalPrice) > 0.02) {
      console.warn(`[FinancialAssertion] ItemRow subtotal mismatch: totalPrice=${itemTotalPrice} vs price*qty=${recomputed}`, item);
    }
  }

  const handlePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    if (v === '') {
      onUpdatePrice(item.id, undefined);
      return;
    }
    const num = Number(v);
    if (!Number.isFinite(num) || num < 0) return;
    if (num > MAX_PRICE) return;
    onUpdatePrice(item.id, num);
  };

  return (
    <div
      ref={forwardedRef}
      className={`${styles.row} ${stateClass} ${highlighted ? styles.highlight : ''}`}
    >
      <div className={styles.mainLine}>
        <button
          type="button"
          className={`${styles.checkBtn} ${isBought ? styles.checkBtnOn : ''}`}
          disabled={isSkip}
          onClick={() => onToggleBought(item.id)}
          aria-label={`Marcar ${item.name} como comprado`}
          aria-pressed={isBought}
        >
          {isBought ? (
            <CircleCheckBig className={styles.checkIcon} strokeWidth={2} />
          ) : (
            <Circle className={styles.checkIcon} strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          className={styles.nameZone}
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          <span className={styles.name}>{item.name}</span>
          {(safeTotalPrice || isSkip) && (
            <span className={styles.metaLine}>
              {isSkip && <span className={styles.skipBadge}>Pulado</span>}
              {safeTotalPrice && (
                <span className={styles.priceTag}>{formatBRL(safeTotalPrice)}</span>
              )}
            </span>
          )}
        </button>

        <div className={styles.qty}>
          <button
            type="button"
            onClick={handleDecrement}
            aria-label={item.qty <= 1 ? 'Remover item' : 'Diminuir quantidade'}
          >
            <Minus className="h-3.5 w-3.5" strokeWidth={2.25} />
          </button>
          <span>{item.qty}</span>
          <button
            type="button"
            onClick={() => onUpdateQty(item.id, +1)}
            aria-label="Aumentar quantidade"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
          </button>
        </div>

        <button
          type="button"
          className={`${styles.expandBtn} ${expanded ? styles.expandBtnOpen : ''}`}
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? 'Recolher detalhes' : 'Expandir detalhes'}
        >
          <ChevronDown className="h-3.5 w-3.5" strokeWidth={2.25} />
        </button>
      </div>

      {expanded && (
        <div className={styles.subLine}>
          <label className={styles.catLabel}>
            <Tag className={styles.catIcon} strokeWidth={1.75} />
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
              max={MAX_PRICE}
              step="0.01"
              placeholder="0,00"
              className={styles.priceInput}
              value={safePrice ?? ''}
              onChange={handlePriceChange}
              aria-label={`Preço unitário de ${item.name}`}
            />
          </label>

          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.actBtn} ${styles.skipAct} ${isSkip ? styles.on : ''}`}
              onClick={() => onToggleSkip(item.id)}
              aria-label={isSkip ? 'Voltar item' : 'Pular item'}
              title="Pular este mês"
            >
              <SkipForward className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className={`${styles.actBtn} ${styles.delAct}`}
              onClick={() => onRemove(item.id)}
              aria-label={`Remover ${item.name}`}
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const categoriesEqual = (prev: ItemRowProps, next: ItemRowProps): boolean => {
  if (prev.item.id !== next.item.id) return false;
  if (prev.item.name !== next.item.name) return false;
  if (prev.item.qty !== next.item.qty) return false;
  if (prev.item.status !== next.item.status) return false;
  if (prev.item.categoryId !== next.item.categoryId) return false;
  if (prev.item.price !== next.item.price) return false;
  if (prev.highlighted !== next.highlighted) return false;

  if (prev.categories.length !== next.categories.length) return false;
  for (let i = 0; i < prev.categories.length; i++) {
    if (prev.categories[i].id !== next.categories[i].id) return false;
    if (prev.categories[i].name !== next.categories[i].name) return false;
  }

  return prev.onToggleBought === next.onToggleBought &&
    prev.onToggleSkip === next.onToggleSkip &&
    prev.onUpdateQty === next.onUpdateQty &&
    prev.onRemove === next.onRemove &&
    prev.onChangeCategory === next.onChangeCategory &&
    prev.onUpdatePrice === next.onUpdatePrice &&
    prev.onRequestRemove === next.onRequestRemove;
};

const ItemRow = memo(ItemRowComponent, categoriesEqual);
ItemRow.displayName = 'ItemRow';

export default ItemRow;
