import { CalendarCheck } from 'lucide-react';
import { ParsedItem } from '@/lib/parseSimpleList';
import { ImportButton } from '../ImportButton';

interface ListActionBarProps {
  onAddItem?: (item: ParsedItem) => Promise<void>;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'warning') => void;
  onFinalizeClick?: () => void;
}

export function ListActionBar({ onAddItem, onShowToast, onFinalizeClick }: ListActionBarProps) {
  return (
    <div className="mx-4 mt-3 flex items-center gap-2.5">
      {onFinalizeClick && (
        <button
          type="button"
          onClick={onFinalizeClick}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 h-11 text-[13.5px] font-semibold text-primary-foreground rounded-2xl transition-all active:scale-[0.98]"
          style={{
            background: 'var(--gradient-brand)',
            boxShadow: '0 8px 22px -10px hsl(var(--primary) / 0.55)',
          }}
        >
          <CalendarCheck className="h-4 w-4" strokeWidth={2.25} />
          <span>Fechar Mês</span>
        </button>
      )}
      {onAddItem && (
        <ImportButton
          onAddItem={onAddItem}
          onShowToast={onShowToast}
          size="sm"
          showLabel={true}
        />
      )}
    </div>
  );
}