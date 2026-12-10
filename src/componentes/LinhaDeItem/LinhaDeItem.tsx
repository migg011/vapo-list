import { memo, useState } from 'react';
import { CircleCheckBig, Circle, Trash2, Pause, Tag, Minus, Plus, ChevronDown } from 'lucide-react';
import styles from '@/componentes/LinhaDeItem/LinhaDeItem.module.css';
import { STATUS_DO_ITEM } from '@/constantes/categorias';
import { PASSO_DE_QUANTIDADE_FRACIONARIA } from '@/constantes/financeiro';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import { formatarQuantidade } from '@/utilitarios/formatacao/quantidade';
import { PRECO_MAXIMO } from '@/utilitarios/validacao/nomeDoItem';
import { compararCategorias, type PropsDaLinhaDeItem } from '@/servicos/analises/comparacaoDeCategorias';
import { EstimativaItem } from '@/componentes/ui/EstimativaItem';
import { montarTextoDoRotuloHonestidade } from '@/constantes/rotulosHonestidade';


interface PropsDaLinhaDeItemComRef extends PropsDaLinhaDeItem {
  forwardedRef?: React.Ref<HTMLDivElement>;
}

function ComponenteLinhaDeItem({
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
  estimativaItem,
  forwardedRef,
}: PropsDaLinhaDeItemComRef) {
  const isBought = item.status === STATUS_DO_ITEM.COMPRADO;
  const isSkip = item.status === STATUS_DO_ITEM.IGNORADO;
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

  // P2 (§11): itens de peso (kg) entram fracionários — o passo do +/−
  // acompanha a unidade: 0,25 nos fracionários (remove entra só abaixo
  // do próprio passo), 1 inteiro segue como sempre.
  const passo = Math.abs(item.qty - Math.round(item.qty)) > 1e-9
    ? PASSO_DE_QUANTIDADE_FRACIONARIA
    : 1;

  const handleDecrement = () => {
    if (item.qty <= passo) {
      onRemove(item.id);
      return;
    }
    onUpdateQty(item.id, -passo);
  };

  const safePrice = typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0 && item.price <= PRECO_MAXIMO
    ? item.price : null;
  const safeQty = typeof item.qty === 'number' && Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 1;
  const itemTotalPrice = typeof item.totalPrice === 'number' && Number.isFinite(item.totalPrice) && item.totalPrice >= 0
    ? item.totalPrice : null;
  // Sem preço digitado, o produto já aparece com a sugestão vinda do histórico
  // de notas fiscais. O valor real do usuário sempre vence; um total real vindo
  // de compra também não é sobrescrito por estimativa.
  const precoEstimadoUnidade =
    typeof estimativaItem?.precoMediano === 'number' &&
    Number.isFinite(estimativaItem.precoMediano) &&
    estimativaItem.precoMediano > 0
      ? estimativaItem.precoMediano
      : null;
  const itemPendente = item.status === STATUS_DO_ITEM.PENDENTE;
  const usandoPrecoEstimado =
    itemPendente &&
    safePrice === null &&
    itemTotalPrice === null &&
    precoEstimadoUnidade !== null;
  const precoExibido =
    safePrice ?? (itemTotalPrice === null ? precoEstimadoUnidade : null);
  const totalPrice = itemTotalPrice ?? (precoExibido !== null ? precoExibido * safeQty : null);
  const safeTotalPrice = totalPrice !== null && Number.isFinite(totalPrice) ? totalPrice : null;
  const rotuloDaEstimativa =
    usandoPrecoEstimado &&
    estimativaItem?.contagem &&
    estimativaItem.dataMaisRecente
      ? montarTextoDoRotuloHonestidade({
          contagem: estimativaItem.contagem,
          escopoUsado: estimativaItem.escopoUsado ?? 'todasLojas',
          dataMaisRecente: estimativaItem.dataMaisRecente,
          nomeDaLoja: estimativaItem.nomeDaLoja,
          faixaMinima: estimativaItem.faixa?.min,
          faixaMaxima: estimativaItem.faixa?.max,
        })
      : null;

  if (import.meta.env.DEV && itemTotalPrice !== null && safePrice !== null) {
    const recomputed = safePrice * safeQty;
    if (Math.abs(recomputed - itemTotalPrice) > 0.02) {
      console.warn(`[FinancialAssertion] LinhaDeItem subtotal mismatch: totalPrice=${itemTotalPrice} vs price*qty=${recomputed}`, item);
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
    if (num > PRECO_MAXIMO) return;
    onUpdatePrice(item.id, num);
  };

  const aceitarPrecoEstimado = () => {
    if (precoEstimadoUnidade !== null) onUpdatePrice(item.id, precoEstimadoUnidade);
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
          {(safeTotalPrice !== null || isSkip) && (
            <span className={styles.metaLine}>
              {isSkip && <span className={styles.skipBadge}>Pausado</span>}
              {safeTotalPrice !== null && (
                <span
                  className={styles.priceTag}
                  title={rotuloDaEstimativa ?? undefined}
                >
                  {usandoPrecoEstimado ? '≈ ' : ''}
                  {formatarMoeda(safeTotalPrice)}
                </span>
              )}
            </span>
          )}
        </div>

        <div className={styles.qty}>
          <button
            type="button"
            onClick={handleDecrement}
            aria-label={item.qty <= passo ? 'Remover item' : 'Diminuir quantidade'}
          >
            <Minus className="h-3.5 w-3.5" strokeWidth={2.25} />
          </button>
          <span>{formatarQuantidade(item.qty)}</span>
          <button
            type="button"
            onClick={() => onUpdateQty(item.id, passo)}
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
              max={PRECO_MAXIMO}
              step="0.01"
              placeholder="0,00"
              className={`${styles.priceInput} ${usandoPrecoEstimado ? styles.priceEstimated : ''}`}
              value={precoExibido ?? ''}
              onChange={handlePriceChange}
              onFocus={(e) => {
                if (usandoPrecoEstimado) e.currentTarget.select();
              }}
              title={usandoPrecoEstimado
                ? `${rotuloDaEstimativa ?? 'Preço estimado pelo histórico de notas'}. Digite para confirmar.`
                : undefined}
              aria-label={usandoPrecoEstimado
                ? `Preço unitário estimado de ${item.name}`
                : `Preço unitário de ${item.name}`}
            />
          </label>

          {usandoPrecoEstimado && (
            <button
              type="button"
              className={styles.useEstimateBtn}
              onClick={aceitarPrecoEstimado}
              aria-label={`Usar o preço estimado de ${item.name}`}
              title={rotuloDaEstimativa ?? undefined}
            >
              Usar estimativa
            </button>
          )}

          <EstimativaItem estimativa={estimativaItem ?? null} />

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

const LinhaDeItem = memo(ComponenteLinhaDeItem, compararCategorias);
LinhaDeItem.displayName = 'LinhaDeItem';

export default LinhaDeItem;
