import { useState, useEffect, useRef, useCallback } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/componentes/ui/popover';
import { Plus } from 'lucide-react';
import styles from './FormularioDeAdicao.module.css';
import type { Categoria, RegistroDoHistorico, SituacaoDeItemNoLote } from '@/tipos';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';
import { CATEGORIA_DE_RESERVA } from '@/constantes/categorias';
import { detectarSegmentosDeItem, type SegmentoDeItem } from '@/biblioteca/detectarSegmentosDeItem';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';
import { validarItemFinanceiro } from '@/utilitarios/validacao/nomeDoItem';
import { useSugestaoDeQuantidade } from '@/ganchos/ui/useSugestaoDeQuantidade';

interface PropsDoFormularioDeAdicao {
  categories: Categoria[];
  onAdd: (name: string, categoryId: string, qty?: number) => unknown;
  onAddParsed?: (item: ItemAnalisado) => Promise<SituacaoDeItemNoLote>;
  onAddCategory: () => void;
  onMultiDetect?: (segments: SegmentoDeItem[]) => void;
  isAdding?: boolean;
  history?: RegistroDoHistorico[];
  idDaSala?: string | null;
}

export default function FormularioDeAdicao({
  categories,
  onAdd,
  onAddParsed,
  onAddCategory,
  onMultiDetect,
  isAdding = false,
  history = [],
  idDaSala,
}: PropsDoFormularioDeAdicao) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState<number>(1);
  const [selectedCat, setSelectedCat] = useState(CATEGORIA_DE_RESERVA);
  const [manualCategory, setManualCategory] = useState(false);
  const [error, setError] = useState('');
  const [catOpen, setCatOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionLock = useRef(false);
  const [suggestedQty, setSuggestedQty] = useState<number | null>(null);

  const { getSuggestion } = useSugestaoDeQuantidade(history, idDaSala ?? null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formSubmittedRef = useRef(false);

  useEffect(() => {
    if (manualCategory && !categories.some((category) => category.id === selectedCat)) {
      setSelectedCat(CATEGORIA_DE_RESERVA);
      setManualCategory(false);
    }
  }, [categories, manualCategory, selectedCat]);

  const sanitizeInput = (input: string): string => {
    let sanitized = input.trim();
    sanitized = sanitized.replace(/<[^>]*>/g, '');
    for (let i = 0; i <= 31; i++) {
      const char = String.fromCharCode(i);
      sanitized = sanitized.replace(new RegExp(char, 'g'), '');
    }
    sanitized = sanitized.replace(/\x7F/g, '');
    if (sanitized.length > 500) {
      sanitized = sanitized.substring(0, 500);
    }
    return sanitized;
  };

  const lookupSuggestion = useCallback(
    (itemName: string) => {
      if (formSubmittedRef.current) return;
      if (!itemName || itemName.trim().length < 2) {
        setSuggestedQty(null);
        return;
      }
      const suggestion = getSuggestion(itemName);
      setSuggestedQty(suggestion);
      if (suggestion !== null && (qty === 1 || qty === 0)) {
        setQty(suggestion);
      }
    },
    [getSuggestion, qty],
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const value = e.target.value;
    setName(value);
    if (error) setError('');
    formSubmittedRef.current = false;

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (formSubmittedRef.current) return;
      lookupSuggestion(value);
    }, 300);
  };

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (isAdding || submissionLock.current) return;
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Quantidade deve ser maior que zero');
      return;
    }
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    formSubmittedRef.current = true;
    const sanitizedName = sanitizeInput(name);
    if (sanitizedName === '') {
      setError('Nome do item não pode estar vazio');
      return;
    }

    submissionLock.current = true;
    setIsSubmitting(true);
    try {
      const segmentation = detectarSegmentosDeItem(sanitizedName);

      if (segmentation.isMulti && onMultiDetect) {
        onMultiDetect(segmentation.items);
        setName('');
        setQty(1);
        setSuggestedQty(null);
        setError('');
        return;
      }

      if (segmentation.items.length === 1 && onAddParsed) {
        const parsed = segmentation.items[0].parsed;
        const effectiveQty = parsed.qty !== 1 ? parsed.qty : qty;
        if (parsed.price !== undefined || effectiveQty !== 1 || manualCategory) {
          const validation = validarItemFinanceiro(parsed.price, effectiveQty);
          if (!validation.valid) {
            setError(validation.error ?? 'Valor inválido');
            return;
          }
          const result = await onAddParsed({
            ...parsed,
            categoryId: manualCategory ? selectedCat : parsed.categoryId,
            price: validation.price ?? undefined,
            qty: validation.qty,
          });
          if (result === 'recusado') {
            setError('Não foi possível adicionar. Confira os dados e tente novamente.');
            return;
          }
          setName('');
          setQty(1);
          setSuggestedQty(null);
          setError('');
          return;
        }
      }

      const fallbackName = segmentation.items.length === 1
        ? segmentation.items[0].parsed.name
        : sanitizedName;
      const effectiveQty = qty || 1;
      const result = await onAdd(fallbackName, selectedCat, effectiveQty);
      if (result && typeof result === 'object' && 'error' in result && result.error) {
        setError(String(result.error));
        return;
      }
      setName('');
      setQty(1);
      setSuggestedQty(null);
      setError('');
    } catch (error) {
      registrarDegradacao({ modulo: 'AddItemForm', mensagem: 'Falha ao adicionar item.', causa: error });
      setError('Não foi possível adicionar. Tente novamente.');
    } finally {
      submissionLock.current = false;
      setIsSubmitting(false);
    }
  };

  const selectedCategory = categories.find((c) => c.id === selectedCat) ?? categories[0];

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.inputRow}>
          <input
            className={`${styles.input} ${error ? styles.inputError : ''}`}
            value={name}
            onChange={handleChange}
            placeholder="Ex: arroz, detergente, maçã…"
            aria-label="Nome do item"
            aria-invalid={Boolean(error)}
             maxLength={500}
          />

        <div className={styles.qtyWrap}>
          <input
            type="number"
            className={`${styles.qtyInput} ${qty === 0 ? styles.qtyInputError : ''}`}
            value={qty || ''}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') { setQty(0); return; }
              const stripped = raw.replace(/^0+(?=\d)/, '');
              const v = Number(stripped);
              if (!isNaN(v) && v >= 0 && v <= 999) {
                setQty(v);
                if (error) setError('');
              }
            }}
            min={0.001}
            step="0.001"
            inputMode="decimal"
            max={999}
            onBlur={() => { if (qty === 0) setQty(1); }}
            aria-label="Quantidade"
            title={suggestedQty !== null ? `Sugerido: ${suggestedQty} (baseado no histórico)` : 'Quantidade'}
          />
          {suggestedQty !== null && suggestedQty === qty && (
            <span className={styles.qtyBadge} title="Quantidade sugerida pelo histórico">
              {suggestedQty}x
            </span>
          )}
        </div>

        <Popover open={catOpen} onOpenChange={setCatOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
               className="shrink-0 inline-flex items-center gap-1.5 pl-2.5 pr-3 h-9 rounded-full bg-muted/70 text-foreground text-xs font-semibold transition-colors hover:bg-muted"
              aria-label="Selecionar categoria"
              title={manualCategory ? `Categoria: ${selectedCategory?.name}` : 'Categoria identificada pelo nome do item'}
            >
               <span
                 className="h-2 w-2 rounded-full"
                 style={{ background: selectedCategory?.color }}
                 aria-hidden
               />
              <span className="max-w-[80px] truncate">{manualCategory ? selectedCategory?.name : 'Automática'}</span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 p-2">
            <div className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground px-2 pb-1">
              Categoria
            </div>
            <div className="max-h-64 overflow-y-auto flex flex-col">
              {categories.map((c) => {
                const active = selectedCat === c.id;
                return (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => {
                      setSelectedCat(c.id);
                      setManualCategory(true);
                      setCatOpen(false);
                    }}
                    className={[
                      'w-full text-left px-2 py-2 rounded-md flex items-center gap-2 text-sm transition-colors',
                      active ? 'bg-accent text-accent-foreground font-semibold' : 'hover:bg-muted/60',
                    ].join(' ')}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ background: c.color }}
                      aria-hidden
                    />
                    <span className="truncate">{c.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setCatOpen(false);
                  onAddCategory();
                }}
                className="w-full text-left px-2 py-2 rounded-md flex items-center gap-2 text-sm border-t border-border mt-1 pt-2 text-muted-foreground hover:bg-muted/60"
              >
                <Plus className="h-4 w-4" />
                Nova categoria
              </button>
            </div>
          </PopoverContent>
        </Popover>
        <button type="submit" className={styles.addBtn} disabled={qty === 0 || isAdding || isSubmitting} aria-label="Adicionar item" aria-busy={isSubmitting}>
          <Plus className="h-5 w-5" strokeWidth={2.5} />
        </button>
      </div>

      {error && (
        <div className={styles.errorMsg} role="alert">
          {error}
        </div>
      )}
    </form>
  );
}
