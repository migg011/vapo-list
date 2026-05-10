import { useState, useMemo } from 'react';
import { Calendar, CircleCheck as CheckCircle, ChevronRight, Info } from 'lucide-react';
import { formatBRL } from '../../utils/formatting/formatCurrency';
import type { HistoryRecord } from '../../types';
import { MonthDetailModal } from '../HistoryView/MonthDetailModal';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface FinalizeMonthViewProps {
  history: HistoryRecord[];
  onFinalizeCurrentMonth: () => void;
  onRemoveRecord: (id: string) => void;
  onInfoClick?: () => void;
}

export default function FinalizeMonthView({
  history,
  onFinalizeCurrentMonth,
  onRemoveRecord,
  onInfoClick,
}: FinalizeMonthViewProps) {
  const [selectedRecord, setSelectedRecord] = useState<HistoryRecord | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('all');

  const sortedHistory = useMemo(() => {
    return [...history].sort((a, b) => a.id.localeCompare(b.id));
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

  const handleViewDetails = (record: HistoryRecord) => {
    setSelectedRecord(record);
    setIsModalOpen(true);
  };

  const previousRecord = useMemo(() => {
    if (!selectedRecord) return null;
    const index = sortedHistory.findIndex(r => r.id === selectedRecord.id);
    if (index <= 0) return null;
    return sortedHistory[index - 1];
  }, [selectedRecord, sortedHistory]);

  const getTopCategoryColors = (record: HistoryRecord) => {
    if (!record.categoryTotals) return [];
    return Object.entries(record.categoryTotals)
      .sort(([, a], [, b]) => b.spent - a.spent)
      .slice(0, 3)
      .map(([id, cat]) => cat.color);
  };

  const handleInfoClick = () => {
    if (onInfoClick) {
      onInfoClick();
    } else {
      setIsInfoOpen(true);
    }
  };

  return (
    <section className="px-4 pb-24 pt-2 space-y-4">
      <MonthDetailModal
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        record={selectedRecord}
        previousRecord={previousRecord ?? undefined}
        onDeleteRecord={onRemoveRecord}
      />

      <header className="space-y-1">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold tracking-tight">Finalizar Mês Atual</h2>
          <Popover open={isInfoOpen} onOpenChange={setIsInfoOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                onClick={handleInfoClick}
                aria-label="Informações sobre fechamento"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
              >
                <Info className="h-5 w-5" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-4" align="end">
              <div className="space-y-3">
                <h3 className="font-semibold text-slate-800">Como funciona o fechamento?</h3>
                <ul className="text-sm text-slate-600 space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-600 mt-0.5">✓</span>
                    <span>Um snapshot do mês atual é salvo no histórico</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-emerald-600 mt-0.5">✓</span>
                    <span>Todos os itens retornam ao status "Pendente"</span>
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
        <p className="text-sm text-muted-foreground">
          Registre um snapshot do mês atual para o histórico.
        </p>
      </header>

      <button
        type="button"
        onClick={onFinalizeCurrentMonth}
        className="w-full rounded-lg px-4 py-3.5 flex items-center justify-center gap-2 bg-primary text-primary-foreground hover:opacity-90 transition-opacity text-sm font-medium shadow-sm"
      >
        <Calendar className="h-5 w-5" />
        Finalizar Mês Atual
      </button>

      {history.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mt-8">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-5 w-5 text-emerald-600" />
              <h3 className="font-semibold text-lg">Histórico de Meses</h3>
            </div>
            
            {availableYears.length > 1 && (
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-28 h-9 text-sm">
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
            <div className="text-center py-8 text-muted-foreground">
              Nenhum mês encontrado para o período selecionado.
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground mb-4">
                Clique em um mês para ver os detalhes completos.
              </p>
              
              <div className="space-y-3">
                {filteredHistory.map((rec) => {
                  const categoryColors = getTopCategoryColors(rec);
                  return (
                    <div
                      key={rec.id}
                      onClick={() => handleViewDetails(rec)}
                      className="group relative bg-white rounded-xl border border-slate-200 p-4 cursor-pointer hover:shadow-md hover:border-emerald-300 hover:scale-[1.01] transition-all duration-200"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs uppercase tracking-wide text-muted-foreground">
                            {rec.id}
                          </div>
                          <div className="font-semibold text-lg capitalize text-slate-800">{rec.monthName}</div>
                          
                          {categoryColors.length > 0 && (
                            <div className="flex items-center gap-1 mt-2">
                              {categoryColors.map((color, idx) => (
                                <div
                                  key={idx}
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: color }}
                                />
                              ))}
                              <span className="text-xs text-muted-foreground ml-1">
                                {rec.topCategoryName && `• ${rec.topCategoryName}`}
                              </span>
                            </div>
                          )}
                          
                          <div className="text-xs text-muted-foreground mt-1">
                            {rec.itemsCount} {rec.itemsCount === 1 ? 'item' : 'itens'}
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-2xl font-bold text-emerald-700">{formatBRL(rec.totalSpent)}</div>
                            <div className="text-xs text-muted-foreground">gasto total</div>
                          </div>
                          <div className="w-8 h-8 rounded-full bg-slate-100 group-hover:bg-emerald-100 flex items-center justify-center transition-colors">
                            <ChevronRight className="h-5 w-5 text-slate-400 group-hover:text-emerald-600" />
                          </div>
                        </div>
                      </div>
                    </div>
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