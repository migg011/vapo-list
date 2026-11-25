import { useState, useMemo } from 'react';
import { Calendar, CircleCheck as CheckCircle, ChevronRight, Info, Loader2, AlertCircle } from 'lucide-react';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import type { RegistroDoHistorico } from '@/tipos';
import { ModalDeDetalheDoMes } from '@/componentes/ModalDeDetalheDoMes/ModalDeDetalheDoMes';
import DialogoDeMes from '@/componentes/DialogoDeMes/DialogoDeMes';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/componentes/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/componentes/ui/select';
import styles from './TelaDeFinalizarMes.module.css';
import type { PedidoDeCorrespondencia } from '@/servicos/analises/correspondenciasDaCompra';
import type { MapaDeApelidos } from '@/servicos/salas/apelidosDeProduto';

interface PropsDaTelaDeFinalizarMes {
  history: RegistroDoHistorico[];
  onFinalizeCurrentMonth: (monthKey?: string) => void;
  onRemoveRecord?: (id: string) => void;
  onInfoClick?: () => void;
  estaFinalizando?: boolean;
  pendingCount?: number;
  apelidos?: MapaDeApelidos;
  ocupado?: boolean;
  aoAlterarCorrespondencia?: (pedido: PedidoDeCorrespondencia) => Promise<void>;
  aoEsquecerApelido?: (chaveFiscal: string) => Promise<void>;
}

export default function TelaDeFinalizarMes({
  history,
  onFinalizeCurrentMonth,
  onRemoveRecord,
  onInfoClick,
  estaFinalizando = false,
  pendingCount = 0,
  apelidos,
  ocupado = false,
  aoAlterarCorrespondencia,
  aoEsquecerApelido,
}: PropsDaTelaDeFinalizarMes) {
  const [selectedRecord, setSelectedRecord] = useState<RegistroDoHistorico | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  const sortedHistory = useMemo(() => {
    return [...history].sort((a, b) => b.id.localeCompare(a.id));
  }, [history]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    history.forEach(rec => {
      const year = rec.id.split('-')[0];
      years.add(year);
    });
    return Array.from(years).sort().reverse();
  }, [history]);

  const filteredHistory = useMemo(() => {
    if (selectedYear === 'all') return sortedHistory;
    return sortedHistory.filter(rec => rec.id.startsWith(selectedYear));
  }, [sortedHistory, selectedYear]);

  const handleViewDetails = (record: RegistroDoHistorico) => {
    setSelectedRecord(record);
    setIsModalOpen(true);
  };

  const previousRecord = useMemo(() => {
    if (!selectedRecord) return null;
    const index = sortedHistory.findIndex(r => r.id === selectedRecord.id);
    if (index <= 0) return null;
    return sortedHistory[index - 1];
  }, [selectedRecord, sortedHistory]);
  const registroSelecionadoAtual = selectedRecord
    ? history.find((registro) => registro.id === selectedRecord.id) ?? null
    : null;

  const getTopCategoryColors = (record: RegistroDoHistorico) => {
    if (!record.categoryTotals) return [];
    return Object.entries(record.categoryTotals)
      .sort(([, a], [, b]) => b.spent - a.spent)
      .slice(0, 3)
      .map(([, cat]) => cat.color);
  };

  const handleInfoClick = () => {
    if (onInfoClick) onInfoClick();
    else setIsInfoOpen(true);
  };

  const handlePickerSelect = (monthKey: string) => {
    setIsPickerOpen(false);
    onFinalizeCurrentMonth(monthKey);
  };

  return (
    <section className={styles.section}>
      <DialogoDeMes
        history={history}
        open={isPickerOpen}
        onSelect={handlePickerSelect}
        onCancel={() => setIsPickerOpen(false)}
      />
      <ModalDeDetalheDoMes
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        record={registroSelecionadoAtual}
        previousRecord={previousRecord ?? undefined}
        apelidos={apelidos}
        onDeleteRecord={onRemoveRecord}
        ocupado={ocupado}
        aoAlterarCorrespondencia={aoAlterarCorrespondencia}
        aoEsquecerApelido={aoEsquecerApelido}
      />

      <div className={styles.header}>
        <div className={styles.headerTop}>
          <h2 className={styles.title}>Fechar Mês</h2>
          <Popover open={isInfoOpen} onOpenChange={setIsInfoOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                onClick={handleInfoClick}
                aria-label="Informações sobre fechamento"
                className={styles.infoBtn}
              >
                <Info className="h-4 w-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-4" align="end">
              <div className="space-y-3">
                <h3 className="font-semibold text-foreground">Como funciona o fechamento?</h3>
                <ul className="text-sm text-muted-foreground space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-600 mt-0.5">✓</span>
                    <span>Um snapshot do mês atual é salvo no histórico</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-600 mt-0.5">✓</span>
                    <span>A lista só será limpa se você confirmar depois de salvar</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-600 mt-0.5">✓</span>
                    <span>Você pode consultar meses anteriores quando quiser</span>
                  </li>
                </ul>
                <p className="text-xs text-muted-foreground pt-2 border-t">
                  O histórico permite análise financeira e controle de gastos ao longo do tempo.
                </p>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <p className={styles.subtitle}>
          Registre um snapshot do mês atual para o histórico.
        </p>
      </div>

      <button
        type="button"
        onClick={() => setIsPickerOpen(true)}
        disabled={estaFinalizando}
        className={styles.finalizeBtn}
        style={{ opacity: estaFinalizando ? 0.7 : 1, cursor: estaFinalizando ? 'wait' : 'pointer' }}
      >
        {estaFinalizando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />}
        {estaFinalizando ? 'Fechando mês...' : 'Finalizar Mês Atual'}
      </button>

      {pendingCount > 0 && (
        <div className={styles.pendingWarning}>
          <AlertCircle className="h-4 w-4" />
          <span>
            Existem <strong>{pendingCount}</strong> {pendingCount === 1 ? 'item pendente' : 'itens pendentes'}.
            Marque todos como comprados antes de salvar a lista atual no histórico.
          </span>
        </div>
      )}

      {history.length > 0 && (
        <div className={styles.historySection}>
          <div className={styles.historyHeader}>
            <div className={styles.historyTitleRow}>
              <CheckCircle className="h-4 w-4 text-emerald-600" />
              <h3 className={styles.historyTitle}>Histórico de Meses</h3>
            </div>
            {availableYears.length > 1 && (
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-24 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {availableYears.map(year => (
                    <SelectItem key={year} value={year}>{year}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {filteredHistory.length === 0 ? (
            <div className={styles.emptyHistory}>
              Nenhum mês encontrado para o período selecionado.
            </div>
          ) : (
            <>
              <p className={styles.historyHint}>
                Clique em um mês para ver os detalhes completos.
              </p>
              <div className={styles.historyList}>
                {filteredHistory.map((rec) => {
                  const categoryColors = getTopCategoryColors(rec);
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => handleViewDetails(rec)}
                      className={styles.historyCard}
                    >
                      <div className={styles.historyCardLeft}>
                        <span className={styles.historyCardId}>{rec.id}</span>
                        <span className={styles.historyCardName}>{rec.monthName}</span>
                        {categoryColors.length > 0 && (
                          <div className={styles.historyCardColors}>
                            {categoryColors.map((color, idx) => (
                              <span
                                key={idx}
                                className={styles.historyColorDot}
                                style={{ backgroundColor: color }}
                              />
                            ))}
                            {rec.topCategoryName && (
                              <span className={styles.historyCardCategory}>
                                • {rec.topCategoryName}
                              </span>
                            )}
                          </div>
                        )}
                        <span className={styles.historyCardMeta}>
                          {rec.itemsCount} {rec.itemsCount === 1 ? 'item' : 'itens'}
                        </span>
                      </div>
                      <div className={styles.historyCardRight}>
                        <span className={styles.historyCardSpend}>
                          {formatarMoeda(rec.totalSpent)}
                        </span>
                        <span className={styles.historyCardSpendLabel}>gasto total</span>
                        <span className={styles.historyCardArrow}>
                          <ChevronRight className="h-4 w-4" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
