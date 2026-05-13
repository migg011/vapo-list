import { CalendarCheck } from 'lucide-react';
import { ParsedItem } from '@/lib/parseSimpleList';
import { ImportButton } from '../ImportButton';
import styles from './ListActionBar.module.css';

interface ListActionBarProps {
  onAddItem?: (item: ParsedItem) => Promise<void>;
  onFinalizeClick?: () => void;
}

export function ListActionBar({ onAddItem, onFinalizeClick }: ListActionBarProps) {
  return (
    <div className={styles.bar}>
      {onFinalizeClick && (
        <button
          type="button"
          onClick={onFinalizeClick}
          className={styles.primaryBtn}
        >
          <CalendarCheck className="h-4 w-4" strokeWidth={2.25} />
          <span>Fechar Mês</span>
        </button>
      )}
      {onAddItem && (
        <ImportButton
          onAddItem={onAddItem}
          size="sm"
          showLabel={true}
        />
      )}
    </div>
  );
}