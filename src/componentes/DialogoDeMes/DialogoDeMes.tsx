import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, Calendar, History } from 'lucide-react';
import type { RegistroDoHistorico } from '@/tipos';
import { formatarMes, obterChaveDoMesAtual, obterMesesParaFechamento } from '@/utilitarios/formatacao/mes';
import styles from './DialogoDeMes.module.css';

interface PropsDoDialogoDeMes {
  finalidade?: 'fechamento' | 'notaFiscal';
  history: RegistroDoHistorico[];
  onSelect: (monthKey: string) => void;
  onCancel: () => void;
  open: boolean;
  /** Mês `AAAA-MM` sugerido pela emissão/chave da nota (notaFiscal). */
  mesSugerido?: string | null;
}

export default function DialogoDeMes({
  finalidade = 'fechamento',
  history,
  onSelect,
  onCancel,
  open,
  mesSugerido = null,
}: PropsDoDialogoDeMes) {
  const ehNotaFiscal = finalidade === 'notaFiscal';
  const titulo = ehNotaFiscal ? 'Salvar nota fiscal' : 'Fechamento de Mês';
  const [step, setStep] = useState<'first' | 'retro'>('first');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setStep('first');
      setSelectedKey(null);
    }
  }, [open]);

  const existingKeys = useMemo(() => {
    const set = new Set<string>();
    history.forEach((r) => set.add(r.id));
    return set;
  }, [history]);

  if (!open) return null;
  const retroMonths = obterMesesParaFechamento().slice(1);

  const handleSelectCurrent = () => {
    onSelect(obterChaveDoMesAtual());
  };

  const handleConfirmRetro = () => {
    if (selectedKey) onSelect(selectedKey);
  };

  return createPortal(
    <div className={styles.overlay} onClick={onCancel}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={ehNotaFiscal ? titulo : "Fechamento de mês"} onClick={(e) => e.stopPropagation()}>
        {step === 'first' ? (
          <>
            <h2 className={styles.title}>{titulo}</h2>
            <p className={styles.subtitle}>
              {ehNotaFiscal ? 'Em qual mês você quer salvar esta nota fiscal?' : 'Este fechamento é referente a qual período?'}
            </p>
            <div className={styles.options}>
              {ehNotaFiscal && mesSugerido && mesSugerido !== obterChaveDoMesAtual() && (
                <button
                  type="button"
                  className={styles.optionBtn}
                  onClick={() => onSelect(mesSugerido)}
                >
                  <Calendar className="h-5 w-5" style={{ color: 'hsl(200 80% 45%)' }} />
                  <div>
                    <div className={styles.optionLabel}>Mês da nota: {formatarMes(mesSugerido)}</div>
                    <div className={styles.optionDesc}>
                      Sugerido pela data de emissão da nota — toque para salvar nele
                    </div>
                  </div>
                </button>
              )}
              <button
                type="button"
                className={styles.optionBtn}
                onClick={handleSelectCurrent}
              >
                <Calendar className="h-5 w-5" style={{ color: 'hsl(158 82% 35%)' }} />
                <div>
                  <div className={styles.optionLabel}>Mês Atual</div>
                  <div className={styles.optionDesc}>
                    {ehNotaFiscal ? 'Adiciona a nota ao histórico deste mês' : 'Fecha o mês corrente com os itens da lista'}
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
                    {ehNotaFiscal ? 'Adiciona a nota ao histórico de um mês anterior' : 'Registrar snapshot de um mês passado'}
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
                const temHistorico = existingKeys.has(key);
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
                    {temHistorico && <span className={styles.disabledTag}>{ehNotaFiscal ? 'Já tem histórico' : 'Já registrado'}</span>}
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
