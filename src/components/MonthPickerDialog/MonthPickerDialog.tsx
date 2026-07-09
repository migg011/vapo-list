import { useState, useMemo } from 'react';
import { ChevronLeft, Calendar, History } from 'lucide-react';
import type { HistoryRecord } from '@/types';
import styles from './MonthPickerDialog.module.css';

interface MonthPickerDialogProps {
  history: HistoryRecord[];
  onSelect: (monthKey: string) => void;
  onCancel: () => void;
  open: boolean;
}

function getPreviousMonthKeys(current: string, count: number): string[] {
  const [y, m] = current.split('-').map(Number);
  const keys: string[] = [];
  for (let i = 1; i <= count; i++) {
    const d = new Date(y, m - 1 - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

function formatMonthKey(key: string): string {
  const [y, m] = key.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

export default function MonthPickerDialog({
  history,
  onSelect,
  onCancel,
  open,
}: MonthPickerDialogProps) {
  const [step, setStep] = useState<'first' | 'retro'>('first');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const retroMonths = useMemo(() => {
    const current = new Date();
    const currentKey = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}`;
    return getPreviousMonthKeys(currentKey, 3);
  }, []);

  const existingKeys = useMemo(() => {
    const set = new Set<string>();
    history.forEach((r) => set.add(r.id));
    return set;
  }, [history]);

  if (!open) return null;

  const handleSelectCurrent = () => {
    const current = new Date();
    const key = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}`;
    onSelect(key);
  };

  const handleConfirmRetro = () => {
    if (selectedKey) onSelect(selectedKey);
  };

  return (
    <div className={styles.overlay} onClick={onCancel}>
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        {step === 'first' ? (
          <>
            <h2 className={styles.title}>Fechamento de Mês</h2>
            <p className={styles.subtitle}>
              Este fechamento é referente a qual período?
            </p>
            <div className={styles.options}>
              <button
                type="button"
                className={styles.optionBtn}
                onClick={handleSelectCurrent}
              >
                <Calendar className="h-5 w-5" style={{ color: 'hsl(158 82% 35%)' }} />
                <div>
                  <div className={styles.optionLabel}>Mês Atual</div>
                  <div className={styles.optionDesc}>
                    Fecha o mês corrente com os itens da lista
                  </div>
                </div>
              </button>
              <button
                type="button"
                className={styles.optionBtn}
                onClick={() => { setStep('retro'); setSelectedKey(null); }}
              >
                <History className="h-5 w-5" style={{ color: 'hsl(200 70% 45%)' }} />
                <div>
                  <div className={styles.optionLabel}>Mês Anterior</div>
                  <div className={styles.optionDesc}>
                    Registrar snapshot de um mês passado
                  </div>
                </div>
              </button>
            </div>
            <div className={styles.footer}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={onCancel}
              >
                Cancelar
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              className={styles.backBtn}
              onClick={() => setStep('first')}
            >
              <ChevronLeft className="h-3 w-3" />
              Voltar
            </button>
            <h2 className={styles.title}>Selecionar Mês Anterior</h2>
            <p className={styles.subtitle}>
              Escolha qual mês anterior deseja registrar:
            </p>
            <div className={styles.monthList}>
              {retroMonths.map((key) => {
                const isDisabled = existingKeys.has(key);
                const isSelected = selectedKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`${styles.monthItem} ${isSelected ? styles.monthItemSelected : ''}`}
                    disabled={isDisabled}
                    onClick={() => setSelectedKey(key)}
                  >
                    <div>
                      <div className={styles.monthName}>{formatMonthKey(key)}</div>
                      <div className={styles.monthKey}>{key}</div>
                    </div>
                    {isDisabled && <span className={styles.disabledTag}>Já finalizado</span>}
                  </button>
                );
              })}
            </div>
            <div className={styles.footer}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={onCancel}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                disabled={!selectedKey}
                onClick={handleConfirmRetro}
              >
                Confirmar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}