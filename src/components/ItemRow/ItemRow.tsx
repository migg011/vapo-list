import { memo, useState } from 'react';
import { CircleCheckBig, Circle, Trash2, Pause, Tag, Minus, Plus, ChevronDown } from 'lucide-react';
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
  onChangeCategory: (id: string, categoryId: string) => void;
  onUpdatePrice: (id: string, price: number | undefined) => void;
  onUpdateName: (id: string, newName: string) => void;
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
  onChangeCategory,
  onUpdatePrice,
  onUpdateName,
  forwardedRef,
}: ItemRowComponentProps) {
  const isBought = item.status === ITEM_STATUS.BOUGHT;
  const isSkip = item.status === ITEM_STATUS.SKIP;
  const stateClass = isBought ? styles.bought : isSkip ? styles.skip : '';
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState("");

  const startEditing = () => {
    if (isBought || isSkip) return;
    setEditValue(item.name);
    setEditing(true);
  };

  const commitEditing = () => {
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === item.name) {
      setEditing(false);
      return;
    }
    onUpdateName(item.id, trimmed);
    setEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitEditing();
    } else if (e.key === "Escape") {
      setEditing(false);
    }
  };

  const handleDecrement = () => {
    if (item.qty <= 1) {
      onRemove(item.id);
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

        <div className={styles.nameZone}>
          {editing ? (
            <input
              type="text"
              className={styles.nameInput}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={commitEditing}
              onKeyDown={handleKeyDown}
              autoFocus
              aria-label="Editar nome do produto"
            />
          ) : (
            <button
              type="button"
              className={styles.nameClickable}
              onClick={startEditing}
              onDoubleClick={() => setExpanded((v) => !v)}
              aria-label={`Editar ${item.name}`}
            >
              <span className={styles.name}>{item.name}</span>
            </button>
          )}
          {(safeTotalPrice || isSkip) && (
            <span className={styles.metaLine}>
              {isSkip && <span className={styles.skipBadge}>Pausado</span>}
              {safeTotalPrice && (
                <span className={styles.priceTag}>{formatBRL(safeTotalPrice)}</span>
              )}
            </span>
          )}
        </div>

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
              aria-label={isSkip ? 'Reativar item' : 'Pausar item'}
              title="Pausar este mês"
            >
              <Pause className="h-4 w-4" strokeWidth={1.75} />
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
    prev.onUpdateName === next.onUpdateName;
};

const ItemRow = memo(ItemRowComponent, categoriesEqual);
ItemRow.displayName = 'ItemRow';

export default ItemRow;
