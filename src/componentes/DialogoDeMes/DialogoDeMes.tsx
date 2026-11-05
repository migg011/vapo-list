import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, Calendar, History } from 'lucide-react';
import type { RegistroDoHistorico } from '@/tipos';
import { formatarMes, obterChaveDoMes, obterChaveDoMesAtual } from '@/utilitarios/formatacao/mes';
import styles from './DialogoDeMes.module.css';

interface PropsDoDialogoDeMes {
  history: RegistroDoHistorico[];
  onSelect: (monthKey: string) => void;
  onCancel: () => void;
  open: boolean;
}

function obterChavesDosMesesAnteriores(chaveAtual: string, quantidade: number): string[] {
  const [ano, mes] = chaveAtual.split('-').map(Number);
  const chaves: string[] = [];
  for (let i = 1; i <= quantidade; i++) {
    chaves.push(obterChaveDoMes(new Date(ano, mes - 1 - i, 1)));
  }
  return chaves;
}

export default function DialogoDeMes({
  history,
  onSelect,
  onCancel,
  open,
}: PropsDoDialogoDeMes) {
  const [step, setStep] = useState<'first' | 'retro'>('first');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setStep('first');
      setSelectedKey(null);
    }
  }, [open]);

  const retroMonths = useMemo(() => {
    return obterChavesDosMesesAnteriores(obterChaveDoMesAtual(), 3);
  }, []);

  const existingKeys = useMemo(() => {
    const set = new Set<string>();
    history.forEach((r) => set.add(r.id));
    return set;
  }, [history]);

  if (!open) return null;

  const handleSelectCurrent = () => {
    onSelect(obterChaveDoMesAtual());
  };

  const handleConfirmRetro = () => {
    if (selectedKey) onSelect(selectedKey);
  };

  return createPortal(
    <div className={styles.overlay} onClick={onCancel}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label="Fechamento de mês" onClick={(e) => e.stopPropagation()}>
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
                    onClick={() => setSelectedKey(key)}
                  >
                    <div>
                      <div className={styles.monthName}>{formatarMes(key)}</div>
                      <div className={styles.monthKey}>{key}</div>
                    </div>
                    {isDisabled && <span className={styles.disabledTag}>Já registrado</span>}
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
    </div>,
    document.body,
  );
}
