import { useMemo, memo, useState, useEffect } from 'react';
import { TrendingUp, TrendingDown, BarChart3, Wallet, Package, X, Trash2, AlertTriangle, Download, ChevronDown, FileText, ArrowLeft, ShoppingCart } from 'lucide-react';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import { formatarQuantidade } from '@/utilitarios/formatacao/quantidade';
import { formatarData } from '@/utilitarios/formatacao/data';
import { ROTULO_DO_STATUS } from '@/constantes/rotulosDoStatus';
import type { ItemDoHistorico, NotaFiscalDoHistorico, RegistroDoHistorico } from '@/tipos';
import { detalharGastosPorCategoria, obterListaUtilizada } from '@/servicos/analises/resumoDoMes';
import { useAvisoSuperior } from '@/contextos/ContextoDeAvisoSuperior';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/componentes/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/componentes/ui/alert-dialog';
import { AbaMetadadosNota } from '@/componentes/AbaMetadadosNota/AbaMetadadosNota';
import { ComparacaoDaCompra } from '@/componentes/ComparacaoDaCompra/ComparacaoDaCompra';
import { CompraImutavel } from '@/componentes/CompraImutavel/CompraImutavel';
import { DialogTrazerItens } from '@/componentes/DialogTrazerItens/DialogTrazerItens';
import { gerarPrefixoDeItemDaNfce } from '@/servicos/nfce/identidadeDoItem';
import type { ResultadoDeTrazerItens } from '@/servicos/compras/trazerItensParaLista';
import type { PedidoDeCorrespondencia } from '@/servicos/analises/correspondenciasDaCompra';
import type { MapaDeApelidos } from '@/servicos/salas/apelidosDeProduto';
import estilos from './ModalDeDetalheDoMes.module.css';

interface PropsDoModalDeDetalheDoMes {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record: RegistroDoHistorico | null;
  previousRecord?: RegistroDoHistorico | null;
  apelidos?: MapaDeApelidos;
  onDeleteRecord?: (id: string) => void;
  ocupado?: boolean;
  aoAlterarCorrespondencia?: (pedido: PedidoDeCorrespondencia) => Promise<void>;
  aoEsquecerApelido?: (chaveFiscal: string) => Promise<void>;
  /** Nota específica aberta direto do histórico (US-07). */
  nota?: NotaFiscalDoHistorico | null;
  /** Traz itens da compra para a lista viva (US-09). */
  aoTrazerItens?: (
    nota: NotaFiscalDoHistorico,
    itensDaCompra: readonly ItemDoHistorico[],
    idsSelecionados: readonly string[],
  ) => Promise<ResultadoDeTrazerItens>;
}

type AbaDaNota = 'metadados' | 'compra' | 'conferencia';

function MonthDetailModalComponent({
  open,
  onOpenChange,
  record,
  previousRecord,
  apelidos,
  onDeleteRecord,
  ocupado = false,
  aoAlterarCorrespondencia,
  aoEsquecerApelido,
  nota,
  aoTrazerItens,
}: PropsDoModalDeDetalheDoMes) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [chaveDaNotaAberta, setChaveDaNotaAberta] = useState<string | null>(null);
  const [trazendoItens, setTrazendoItens] = useState(false);
  const [abaDaNota, setAbaDaNota] = useState<AbaDaNota>('metadados');
  const { showToast } = useAvisoSuperior();

  async function exportarRegistro(): Promise<void> {
    if (!record) return;
    try {
      const { exportarHistoricoEmPdf } = await import('@/servicos/analises/exportacao');
      exportarHistoricoEmPdf(record, []);
    } catch (erro) {
      registrarDegradacao({ modulo: "ModalDeDetalheDoMes", mensagem: "Falha ao exportar o histórico em PDF.", causa: erro });
      showToast("Não foi possível exportar o PDF.", "erro");
    }
  }

  const gastosPorCategoria = useMemo(() => record ? detalharGastosPorCategoria(record) : [], [record]);
  const listaUtilizada = useMemo(() => record ? obterListaUtilizada(record) : [], [record]);

  const notaInterna = useMemo(() => {
    if (!record || !chaveDaNotaAberta) return null;
    return record.notasFiscais?.find((registrada) => registrada.chaveDeAcesso === chaveDaNotaAberta) ?? null;
  }, [record, chaveDaNotaAberta]);

  const notaSelecionada = nota ?? notaInterna;

  const itensDaNota = useMemo(() => {
    if (!record || !notaSelecionada) return [];
    const prefixo = gerarPrefixoDeItemDaNfce(notaSelecionada.chaveDeAcesso);
    return record.items.filter((item) => item.id.startsWith(prefixo));
  }, [record, notaSelecionada]);

  const itensDaCompra = notaSelecionada ? (notaSelecionada.itens ?? itensDaNota) : [];

  const chaveSelecionada = notaSelecionada?.chaveDeAcesso ?? null;

  useEffect(() => {
    setAbaDaNota('metadados');
    setTrazendoItens(false);
  }, [chaveSelecionada]);

  const alterarAberturaDoResumo = (aberto: boolean): void => {
    if (!aberto) {
      setChaveDaNotaAberta(null);
      setTrazendoItens(false);
    }
    onOpenChange(aberto);
  };

  const comparison = useMemo(() => {
    if (!previousRecord || !record) return null;

    const diff = record.totalSpent - previousRecord.totalSpent;
    const pctChange = previousRecord.totalSpent > 0
      ? ((diff / previousRecord.totalSpent) * 100)
      : 0;

    return { diff, pctChange, direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'same' };
  }, [record, previousRecord]);

  const handleDelete = () => {
    if (record && onDeleteRecord) {
      onDeleteRecord(record.id);
      setShowDeleteConfirm(false);
      onOpenChange(false);
    }
  };

  if (!record) return null;

  const conferenciaDaNota = notaSelecionada ? (
    <ComparacaoDaCompra
      planejados={notaSelecionada.listaUtilizada}
      comprados={itensDaNota}
      correspondencias={notaSelecionada.correspondencias}
      apelidos={apelidos}
      ocupado={ocupado}
      aoAlterarCorrespondencia={aoAlterarCorrespondencia ? (alteracao) => aoAlterarCorrespondencia({
        ...alteracao, chaveDeAcesso: notaSelecionada.chaveDeAcesso, mes: record.id,
      }) : undefined}
      aoEsquecerApelido={aoEsquecerApelido}
    />
  ) : null;

  const confirmarTrazIten = notaSelecionada && aoTrazerItens
    ? (idsSelecionados: readonly string[]) =>
        aoTrazerItens(notaSelecionada, itensDaCompra, idsSelecionados)
    : undefined;

  return (
    <>
      <Dialog open={open} onOpenChange={alterarAberturaDoResumo}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto p-6 sm:p-7 [&>button:last-child]:hidden">
          <button
            onClick={() => alterarAberturaDoResumo(false)}
            aria-label="Fechar resumo"
            className="absolute right-4 top-4 w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 dark:hover:bg-emerald-800/60 flex items-center justify-center transition-colors z-10"
          >
            <X className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </button>

          {notaSelecionada ? (
            <>
              <DialogHeader className="pb-4 border-b border-border pr-12">
                <DialogTitle className="text-xl font-semibold tracking-tight flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40">
                    <FileText className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                  </div>
                  Nota fiscal de {record.monthName}
                </DialogTitle>
                <DialogDescription>
                  {notaSelecionada.nomeDaLoja ?? 'Compra registrada'}
                  {notaSelecionada.dataDeEmissao ? ` · ${formatarData(notaSelecionada.dataDeEmissao)}` : ''}
                </DialogDescription>
              </DialogHeader>

              {!nota && (
                <button
                  type="button"
                  onClick={() => setChaveDaNotaAberta(null)}
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Voltar ao resumo do mês
                </button>
              )}

              <div className={estilos.abas} role="tablist" aria-label="Seções da nota fiscal">
                {([
                  ['metadados', 'Metadados'],
                  ['compra', 'Compra'],
                  ['conferencia', 'Conferência'],
                ] as const).map(([chave, rotulo]) => (
                  <button
                    key={chave}
                    type="button"
                    role="tab"
                    id={`aba-da-nota-${chave}`}
                    aria-selected={abaDaNota === chave}
                    aria-controls={`painel-da-nota-${chave}`}
                    onClick={() => setAbaDaNota(chave)}
                    className={estilos.aba}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>

              <div className="pt-4">
                {abaDaNota === 'metadados' && (
                  <div role="tabpanel" id="painel-da-nota-metadados" aria-labelledby="aba-da-nota-metadados">
                    <AbaMetadadosNota nota={notaSelecionada} />
                  </div>
                )}
                {abaDaNota === 'compra' && (
                  <div role="tabpanel" id="painel-da-nota-compra" aria-labelledby="aba-da-nota-compra">
                    <CompraImutavel nota={notaSelecionada} itens={itensDaCompra} />
                    {confirmarTrazIten && itensDaCompra.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTrazendoItens(true)}
                        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
                      >
                        <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                        Trazer itens para a lista
                      </button>
                    )}
                  </div>
                )}
                {abaDaNota === 'conferencia' && (
                  <div role="tabpanel" id="painel-da-nota-conferencia" aria-labelledby="aba-da-nota-conferencia">
                    {conferenciaDaNota}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <DialogHeader className="pb-5 border-b border-border pr-12">
                <DialogTitle className="text-xl font-semibold tracking-tight flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40">
                    <BarChart3 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                  </div>
                  Resumo do mês de {record.monthName}
                </DialogTitle>
                <DialogDescription className="sr-only">Gastos detalhados e lista de compras do mês.</DialogDescription>
              </DialogHeader>

              <div className="space-y-6 pt-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
                    <div className="h-1 bg-blue-500" />
                    <div className="p-5 flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        <BarChart3 className="h-5 w-5 text-blue-500 shrink-0" />
                        <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Projetado</span>
                      </div>
                      <div className="text-2xl font-extrabold tabular-nums tracking-tight text-foreground leading-none">
                        {formatarMoeda(record.totalProjected)}
                      </div>
                    </div>
                  </div>

                  <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
                    <div className="h-1 bg-emerald-500" />
                    <div className="p-5 flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        <Wallet className="h-5 w-5 text-emerald-500 shrink-0" />
                        <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Total Gasto</span>
                      </div>
                      <div className="text-2xl font-extrabold tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400 leading-none">
                        {formatarMoeda(record.totalSpent)}
                      </div>
                    </div>
                  </div>

                  <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
                    <div className="h-1 bg-purple-500" />
                    <div className="p-5 flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        <Package className="h-5 w-5 text-purple-500 shrink-0" />
                        <span className="text-xs uppercase tracking-widest font-semibold text-muted-foreground">Itens</span>
                      </div>
                      <div className="text-2xl font-extrabold tabular-nums tracking-tight text-foreground leading-none">
                        {record.itemsCount}
                      </div>
                    </div>
                  </div>
                </div>

                {Boolean(record.notasFiscais?.length) && (
                  <section className="space-y-2">
                    <h3 className="text-sm font-bold text-foreground">Notas fiscais registradas</h3>
                    <ul className="space-y-1 text-sm text-muted-foreground">
                      {record.notasFiscais?.map((registrada) => (
                        <li key={registrada.chaveDeAcesso} className="space-y-1 py-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>
                              {registrada.nomeDaLoja ? `${registrada.nomeDaLoja} · ` : `NFC-e final ${registrada.chaveDeAcesso.slice(-6)} · `}
                              {registrada.quantidadeDeItens} {registrada.quantidadeDeItens === 1 ? "item" : "itens"} · {formatarMoeda(registrada.total)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setChaveDaNotaAberta(registrada.chaveDeAcesso)}
                              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-900/30"
                            >
                              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                              Ver nota fiscal
                            </button>
                          </div>
                          <ComparacaoDaCompra
                            planejados={registrada.listaUtilizada}
                            comprados={record.items.filter((item) => item.id.startsWith(gerarPrefixoDeItemDaNfce(registrada.chaveDeAcesso)))}
                            correspondencias={registrada.correspondencias}
                            apelidos={apelidos}
                            ocupado={ocupado}
                            aoAlterarCorrespondencia={aoAlterarCorrespondencia ? (alteracao) => aoAlterarCorrespondencia({
                              ...alteracao, chaveDeAcesso: registrada.chaveDeAcesso, mes: record.id,
                            }) : undefined}
                            aoEsquecerApelido={aoEsquecerApelido}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {comparison && (
                  <div className="flex items-center gap-4 px-5 py-4 bg-muted/50 rounded-lg border border-border">
                    {comparison.direction === 'up' && (
                      <>
                        <div className="p-1.5 rounded-full bg-red-100 dark:bg-red-900/30 shrink-0">
                          <TrendingUp className="h-4 w-4 text-red-600 dark:text-red-400" />
                        </div>
                        <span className="text-sm text-muted-foreground">
                          <span className="font-semibold text-red-600 dark:text-red-400">+{comparison.pctChange.toFixed(0)}%</span> versus mês anterior
                        </span>
                      </>
                    )}
                    {comparison.direction === 'down' && (
                      <>
                        <div className="p-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 shrink-0">
                          <TrendingDown className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        </div>
                        <span className="text-sm text-muted-foreground">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">{comparison.pctChange.toFixed(0)}%</span> versus mês anterior
                        </span>
                      </>
                    )}
                    {comparison.direction === 'same' && (
                      <>
                        <div className="p-1.5 rounded-full bg-muted shrink-0">
                          <TrendingDown className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <span className="text-sm text-muted-foreground">
                          <span className="font-semibold">0%</span> versus mês anterior
                        </span>
                      </>
                    )}
                  </div>
                )}

                {gastosPorCategoria.length > 0 && (
                  <section className="space-y-4">
                    <h3 className="text-sm font-bold tracking-wide text-foreground">Gastos por categoria</h3>
                    <div className="space-y-2.5">
                      {gastosPorCategoria.map((categoria) => {
                        const principal = categoria.produtos[0];
                        const proporcao = record.totalSpent > 0 ? categoria.gasto / record.totalSpent : 0;
                        return (
                          <details key={categoria.id} className="group rounded-xl border border-border bg-card shadow-sm">
                            <summary className={`${estilos.resumoDaCategoria} cursor-pointer rounded-xl p-4 focus-visible:outline focus-visible:outline-ring`}>
                              <div className="flex items-center gap-2 text-sm text-foreground">
                                <span className="min-w-0 flex-1 break-words font-semibold">{categoria.nome}</span>
                                <span className="shrink-0 font-bold tabular-nums">{formatarMoeda(categoria.gasto)}</span>
                                <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground group-open:rotate-180" />
                              </div>
                              {principal && principal.gasto > 0 && (
                                <p className="mt-1 break-words text-xs text-muted-foreground">
                                  Maior gasto · {principal.nome} · {formatarMoeda(principal.gasto)}
                                </p>
                              )}
                              <div aria-hidden="true" className="mt-3 h-2 bg-muted rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${Math.min(Math.max(proporcao, 0), 1) * 100}%`, backgroundColor: categoria.cor }}
                                />
                              </div>
                            </summary>
                            {categoria.produtos.length > 0 ? (
                              <ol aria-label={`Itens comprados em ${categoria.nome}`} className="divide-y border-t border-border px-4 text-sm">
                                {categoria.produtos.map((produto) => (
                                  <li key={produto.nome} className="flex justify-between gap-2 py-3">
                                    <div className="min-w-0 break-words">
                                      <div className="font-medium">{produto.nome}</div>
                                      <div className="text-xs text-muted-foreground">Qtd. {formatarQuantidade(produto.quantidade)}</div>
                                    </div>
                                    <span className="shrink-0 font-semibold tabular-nums">{formatarMoeda(produto.gasto)}</span>
                                  </li>
                                ))}
                              </ol>
                            ) : (
                              <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                                Nenhum item comprado disponível para esta categoria.
                              </p>
                            )}
                          </details>
                        );
                      })}
                    </div>
                  </section>
                )}

                <section aria-label="Lista usada no mês" className="space-y-3">
                  <h3 className="text-sm font-bold text-foreground">Lista usada no mês</h3>
                  {listaUtilizada.length > 0 ? (
                    <ul className="divide-y rounded-xl border border-border bg-card px-4 text-sm">
                      {listaUtilizada.map((item) => (
                        <li key={item.id} className="flex items-start justify-between gap-2 py-3">
                          <div className="min-w-0 break-words">
                            <div className="font-medium">{item.name}</div>
                            <div className="text-xs text-muted-foreground">Qtd. {formatarQuantidade(item.qty)}</div>
                          </div>
                          <span className="shrink-0 text-xs text-muted-foreground">{ROTULO_DO_STATUS[item.status]}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">Nenhuma lista de compras foi salva para este mês.</p>
                  )}
                </section>
              </div>

              <div className="pt-5 mt-6 border-t border-border flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => void exportarRegistro()}
                  className="flex items-center gap-2 px-3 py-1.5 text-sm text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 rounded-md transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Exportar PDF
                </button>
                {onDeleteRecord && (
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="flex items-center gap-2 px-3 py-1.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors ml-auto"
                  >
                    <Trash2 className="h-4 w-4" />
                    Excluir este mês
                  </button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {notaSelecionada && confirmarTrazIten && (
        <DialogTrazerItens
          open={trazendoItens && open}
          onOpenChange={setTrazendoItens}
          itens={itensDaCompra}
          aoConfirmar={confirmarTrazIten}
        />
      )}

      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-red-100 dark:bg-red-900/40">
                <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
              </div>
              <AlertDialogTitle>Excluir histórico?</AlertDialogTitle>
            </div>
          </AlertDialogHeader>
          <AlertDialogDescription className="text-muted-foreground">
            O histórico de <span className="font-semibold text-foreground">{record?.monthName}</span> será removido permanentemente.
            Todos os dados financeiros, categorias e informações relacionadas a este mês serão perdidos.
          </AlertDialogDescription>
          <AlertDialogFooter className="mt-4">
            <AlertDialogCancel className="px-4 py-2 bg-muted hover:bg-muted/80 text-foreground rounded-lg">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg"
            >
              Sim, excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export const ModalDeDetalheDoMes = memo(MonthDetailModalComponent);
