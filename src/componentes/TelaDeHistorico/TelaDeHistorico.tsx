import { useState, useMemo } from 'react';
import { Trophy, Eye, FileText } from 'lucide-react';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import { formatarData } from '@/utilitarios/formatacao/data';
import type { ItemDoHistorico, NotaFiscalDoHistorico, RegistroDoHistorico } from '@/tipos';
import { ModalDeDetalheDoMes } from '../ModalDeDetalheDoMes/ModalDeDetalheDoMes';
import type { ResultadoDeTrazerItens } from '@/servicos/compras/trazerItensParaLista';
import type { PedidoDeCorrespondencia } from '@/servicos/analises/correspondenciasDaCompra';
import type { MapaDeApelidos } from '@/servicos/salas/apelidosDeProduto';

interface PropsDaTelaDeHistorico {
  history: RegistroDoHistorico[];
  onRemoveRecord?: (id: string) => void;
  apelidos?: MapaDeApelidos;
  ocupado?: boolean;
  aoAlterarCorrespondencia?: (pedido: PedidoDeCorrespondencia) => Promise<void>;
  aoEsquecerApelido?: (chaveFiscal: string) => Promise<void>;
  aoTrazerItens?: (
    nota: NotaFiscalDoHistorico,
    itensDaCompra: readonly ItemDoHistorico[],
    idsSelecionados: readonly string[],
  ) => Promise<ResultadoDeTrazerItens>;
}

export default function TelaDeHistorico({
  history, onRemoveRecord, apelidos, ocupado = false, aoAlterarCorrespondencia, aoEsquecerApelido, aoTrazerItens,
}: PropsDaTelaDeHistorico) {
  const [selectedRecord, setSelectedRecord] = useState<RegistroDoHistorico | null>(null);
  const [selectedNota, setSelectedNota] = useState<NotaFiscalDoHistorico | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const sortedHistory = useMemo(() => {
    return [...history].sort((a, b) => a.id.localeCompare(b.id));
  }, [history]);

  const handleViewDetails = (record: RegistroDoHistorico) => {
    setSelectedRecord(record);
    setSelectedNota(null);
    setIsModalOpen(true);
  };

  const handleViewNota = (record: RegistroDoHistorico, nota: NotaFiscalDoHistorico) => {
    setSelectedRecord(record);
    setSelectedNota(nota);
    setIsModalOpen(true);
  };

  const alterarAberturaDoModal = (aberto: boolean): void => {
    setIsModalOpen(aberto);
    if (!aberto) setSelectedNota(null);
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

  return (
    <section className="px-4 pb-24 pt-2 space-y-6">
      <ModalDeDetalheDoMes
        open={isModalOpen}
        onOpenChange={alterarAberturaDoModal}
        record={registroSelecionadoAtual}
        nota={selectedNota}
        previousRecord={previousRecord ?? undefined}
        apelidos={apelidos}
        onDeleteRecord={onRemoveRecord}
        ocupado={ocupado}
        aoAlterarCorrespondencia={aoAlterarCorrespondencia}
        aoEsquecerApelido={aoEsquecerApelido}
        aoTrazerItens={aoTrazerItens}
      />
      
      {/* Container visualmente separado do restante da tela */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mt-8">
        <header className="space-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Consultar Histórico de Meses Anteriores</h2>
          <p className="text-sm text-muted-foreground">
            Análise detalhada dos fechamentos mensais para controle financeiro.
          </p>
        </header>
        
        {history.length === 0 ? (
          <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
            Nenhum mês finalizado ainda. Use "Finalizar mês atual" para registrar o primeiro.
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Clique no ícone de visualização para analisar detalhadamente cada fechamento mensal.
            </p>
            <ol className="relative border-l-2 border-emerald-200 ml-3 space-y-4 pl-5">
              {history.map((rec) => (
                <li key={rec.id} className="relative">
                  <span className="absolute -left-[27px] top-2 h-3 w-3 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
                  <article className="rounded-xl border bg-card p-4 shadow-sm hover:shadow-md transition-shadow">
                    <header className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs uppercase tracking-wide text-muted-foreground">
                          {rec.id}
                        </div>
                        <div className="font-semibold text-base capitalize truncate">
                          {rec.monthName}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div className="text-lg font-bold tabular-nums text-emerald-700">
                            {formatarMoeda(rec.totalSpent)}
                          </div>
                          <div className="text-[10px] uppercase text-muted-foreground tracking-wide">
                            gasto
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleViewDetails(rec)}
                          className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                          title="Ver detalhes do mês"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </div>
                    </header>

                    {Boolean(rec.notasFiscais?.length) && (
                      <ul className="mt-3 space-y-2" aria-label={`Notas fiscais de ${rec.monthName}`}>
                        {rec.notasFiscais?.map((nota) => (
                          <li key={nota.chaveDeAcesso}>
                            <button
                              type="button"
                              onClick={() => handleViewNota(rec, nota)}
                              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500"
                            >
                              <span className="flex items-center justify-between gap-2">
                                <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
                                  <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                                  <span className="truncate">
                                    {nota.nomeDaLoja ?? `NFC-e final ${nota.chaveDeAcesso.slice(-6)}`}
                                  </span>
                                </span>
                                <span className="shrink-0 text-sm font-semibold tabular-nums">
                                  {formatarMoeda(nota.total)}
                                </span>
                              </span>
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                {nota.dataDeEmissao ? `${formatarData(nota.dataDeEmissao)} · ` : ''}
                                {nota.quantidadeDeItens} {nota.quantidadeDeItens === 1 ? 'item' : 'itens'}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {rec.topCategoryName ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-xs font-medium border border-emerald-200">
                          <Trophy className="h-3 w-3" />
                          Maior gasto: {rec.topCategoryName}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">Sem categoria de destaque</span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {rec.itemsCount} {rec.itemsCount === 1 ? 'item' : 'itens'}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Estimado: {formatarMoeda(rec.totalProjected)}
                      </span>
                    </div>

                    {onRemoveRecord && <div className="mt-3 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => onRemoveRecord(rec.id)}
                        className="text-xs text-destructive hover:underline"
                      >
                        Remover registro
                      </button>
                    </div>}
                  </article>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
