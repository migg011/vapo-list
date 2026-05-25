import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Plus } from 'lucide-react';
import styles from './AddForm.module.css';
import type { Category } from '../../types';
import { detectItemSegments, type ItemSegment } from '@/lib/detectItemSegments';
import type { ParsedItem } from '@/lib/parseSimpleList';
import { validateFinancialItem } from '@/utils/validation/validateItemName';

interface AddFormProps {
  categories: Category[];
  onAdd: (name: string, categoryId: string) => unknown;
  onAddParsed?: (item: ParsedItem) => void;
  onAddCategory: () => void;
  onMultiDetect?: (segments: ItemSegment[]) => void;
  isAdding?: boolean;
}

export default function AddForm({ categories, onAdd, onAddParsed, onAddCategory, onMultiDetect, isAdding = false }: AddFormProps) {
  const [name, setName] = useState('');
  const [selectedCat, setSelectedCat] = useState(categories[0]?.id ?? 'outros');
  const [error, setError] = useState('');
  const [catOpen, setCatOpen] = useState(false);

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

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (isAdding) return;
    const sanitizedName = sanitizeInput(name);
    if (sanitizedName === '') {
      setError('Nome do item não pode estar vazio');
      return;
    }

    const segmentation = detectItemSegments(sanitizedName);

    // Multi-item: open batch preview
    if (segmentation.isMulti && onMultiDetect) {
      onMultiDetect(segmentation.items);
      setName('');
      setError('');
      return;
    }

    // Single parsed item with price or qty > 1: validate and use parsed data
    if (segmentation.items.length === 1 && onAddParsed) {
      const parsed = segmentation.items[0].parsed;
      if (parsed.price !== undefined || parsed.qty > 1) {
        const validation = validateFinancialItem(parsed.price, parsed.qty);
        if (!validation.valid) {
          setError(validation.error ?? 'Valor inválido');
          return;
        }
        onAddParsed({ ...parsed, price: validation.price ?? undefined, qty: validation.qty });
        setName('');
        setError('');
        return;
      }
    }

    // Fallback: plain text add (no price, qty=1)
    const fallbackName = segmentation.items.length === 1
      ? segmentation.items[0].parsed.name
      : sanitizedName;
    const result = await onAdd(fallbackName, selectedCat);
    if (result && typeof result === 'object' && 'error' in result && result.error) {
      setError(String(result.error));
      return;
    }
    setName('');
    setError('');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    setName(e.target.value);
    if (error) setError('');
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
         <Popover open={catOpen} onOpenChange={setCatOpen}>
           <PopoverTrigger asChild>
             <button
               type="button"
                className="shrink-0 inline-flex items-center gap-1.5 pl-2.5 pr-3 h-9 rounded-full bg-muted/70 text-foreground text-xs font-semibold transition-colors hover:bg-muted"
               aria-label="Selecionar categoria"
               title={`Categoria: ${selectedCategory?.name ?? 'Outros'}`}
             >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: selectedCategory?.color }}
                  aria-hidden
                />
               <span className="max-w-[80px] truncate">{selectedCategory?.name ?? 'Categoria'}</span>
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
         <button type="submit" className={styles.addBtn} aria-label="Adicionar item">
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