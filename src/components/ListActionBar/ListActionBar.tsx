import { CalendarCheck, Upload } from 'lucide-react';
import { ParsedItem } from '@/lib/parseSimpleList';
import { ImportButton } from '../ImportButton';

interface ListActionBarProps {
  onAddItem?: (item: ParsedItem) => Promise<void>;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'warning') => void;
  onFinalizeClick?: () => void;
}

export function ListActionBar({ onAddItem, onShowToast, onFinalizeClick }: ListActionBarProps) {
  return (
    <div className="px-4 py-3 flex items-center justify-between border-b border-border/50">
      {/* Botão Fechar Mês - CTA principal (esquerda) */}
      {onFinalizeClick && (
        <button
          type="button"
          onClick={onFinalizeClick}
          className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-lg transition-colors"
        >
          <CalendarCheck className="h-4 w-4" />
          <span>Fechar Mês</span>
        </button>
      )}
      
      {/* Botão Importar - usando componente original */}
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