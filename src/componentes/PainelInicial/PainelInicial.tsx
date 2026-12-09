import { Upload, BarChart3, CalendarCheck, History, ScanLine, BadgeDollarSign } from 'lucide-react';
import { formatarMoeda } from '@/utilitarios/formatacao/moeda';
import type { EstatisticasDaLista } from '@/tipos';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';
import type { SituacaoDeItemNoLote } from '@/componentes/AplicacaoDeCompras/tipos';
import type { ProjetadoComEstimativa } from '@/servicos/analises/estimativaDaLista';
import { ModalDeImportacao } from '@/componentes/ModalDeImportacao/ModalDeImportacao';
import { useState } from 'react';
import estilos from './PainelInicial.module.css';

interface AcaoRapida {
  id: string;
  label: string;
  Icon: typeof Upload;
  onClick?: () => void;
  disabled?: boolean;
}

interface PropsDoPainelInicial {
  stats: EstatisticasDaLista;
  onAddItem?: (item: ItemAnalisado) => Promise<SituacaoDeItemNoLote>;
  onReportClick: () => void;
  onFinalizeClick?: () => void;
  onHistoryClick: () => void;
  onOpenScanner?: () => void;
  aguardandoLeituraDaNota?: boolean;
  nfcTotalValue?: number | null;
  reconcileVersion?: number;
  /** Projetado exibido: preços reais + estimativa dos itens sem preço. */
  projetadoComEstimativa?: ProjetadoComEstimativa;
  /** Aplica de uma vez a estimativa nos itens pendentes sem preço (gesto do usuário). */
  onAplicarEstimativas?: () => void;
  quantidadeAplicavel?: number;
}

const MENSAGEM_DE_LEITURA_PENDENTE = 'Lista concluída — leia a nota fiscal para registrar a compra.';

export function PainelInicial({
  stats,
  onAddItem,
  onReportClick,
  onFinalizeClick,
  onHistoryClick,
  onOpenScanner,
  aguardandoLeituraDaNota = false,
  projetadoComEstimativa,
  onAplicarEstimativas,
  quantidadeAplicavel = 0,
}: PropsDoPainelInicial) {
  const [importOpen, setImportOpen] = useState(false);
  const [confirmandoAplicacao, setConfirmandoAplicacao] = useState(false);

  const projetadoExibido = projetadoComEstimativa?.projetadoTotal ?? stats.projected;
  const estimadoNaLista = projetadoComEstimativa?.projetadoEstimado ?? 0;
  const temEstimativa = estimadoNaLista > 0;

  const actions: AcaoRapida[] = [
    { id: 'import', label: 'Importar Lista', Icon: Upload, onClick: onAddItem ? () => setImportOpen(true) : undefined, disabled: !onAddItem },
    { id: 'scan', label: 'Escanear', Icon: ScanLine, onClick: onOpenScanner },
    { id: 'report', label: 'Ver Gastos', Icon: BarChart3, onClick: onReportClick },
    { id: 'finalize', label: 'Salvar Mês', Icon: CalendarCheck, onClick: onFinalizeClick },
    { id: 'history', label: 'Historico', Icon: History, onClick: onHistoryClick },
  ];

  const progressPct = Math.round(stats.progress * 100);

  return (
    <div className="px-4 -mt-3 relative z-10 space-y-2">
      {/* Métricas compactas */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-[0_4px_16px_-4px_hsl(0_0%_0%/0.06)] p-3.5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              No carrinho
            </p>
            <p className="text-xl font-extrabold text-foreground tracking-tight tabular-nums leading-none mt-1">
              {formatarMoeda(stats.spent)}
            </p>
          </div>
          <div className="text-right min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              Projetado
            </p>
            <p className="text-sm font-bold text-muted-foreground tabular-nums leading-none mt-1">
              {temEstimativa ? "≈ " : ""}
              {formatarMoeda(projetadoExibido)}
            </p>
            {temEstimativa && (
              <p className="text-[10px] text-muted-foreground/70 tabular-nums leading-none mt-1">
                inclui ≈ {formatarMoeda(estimadoNaLista)} estimado
              </p>
            )}
          </div>
        </div>

        {/* Barra de progresso */}
        <div className="mt-3 h-1 rounded-full bg-muted overflow-hidden">
          {progressPct > 0 && (
            <div
              className="h-full bg-gradient-to-r from-primary to-primary/80 rounded-full transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          )}
        </div>

        {/* Status pills */}
        <div className="flex items-center gap-3 mt-2.5 text-[11px] font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            {stats.bought} no carrinho
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            {stats.pending} faltando
          </span>
          {stats.skip > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />
              {stats.skip} pausado
            </span>
          )}
        </div>

        {onAplicarEstimativas && quantidadeAplicavel > 0 && (
          <button
            type="button"
            className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary active:scale-[0.98] transition-transform"
            onClick={() => {
              if (!confirmandoAplicacao) { setConfirmandoAplicacao(true); return; }
              setConfirmandoAplicacao(false);
              onAplicarEstimativas();
            }}
          >
            <BadgeDollarSign className="h-4 w-4" />
            {confirmandoAplicacao
              ? `Confirmar em ${quantidadeAplicavel} ${quantidadeAplicavel === 1 ? 'item' : 'itens'}? Viram preço editável do item`
              : `Aplicar preços estimados em ${quantidadeAplicavel} ${quantidadeAplicavel === 1 ? 'item sem preço' : 'itens sem preço'}`}
          </button>
        )}
      </div>

      {/* Grid de ações rápidas */}
      <div className="grid grid-cols-5 gap-2">
        {actions.map(({ id, label, Icon, onClick, disabled }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            disabled={disabled}
            title={id === 'scan' && aguardandoLeituraDaNota ? MENSAGEM_DE_LEITURA_PENDENTE : undefined}
            className={`group flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-card border border-border/50 hover:border-primary/30 hover:bg-primary/5 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100${id === 'scan' && aguardandoLeituraDaNota ? ` ${estilos.destaqueDeTrovao}` : ''}`}
          >
            <div className="w-9 h-9 rounded-xl bg-primary/10 group-hover:bg-primary/15 flex items-center justify-center transition-colors">
              <Icon className="h-[18px] w-[18px] text-primary" strokeWidth={2} />
            </div>
            <span className={`px-1 text-center leading-tight ${id === 'history' ? 'text-[10px] font-medium tracking-wide text-foreground/90' : 'text-[10.5px] font-semibold text-foreground tracking-tight'}`}>
              {label}
            </span>
          </button>
        ))}
      </div>

      {onAddItem && (
        <ModalDeImportacao
          isOpen={importOpen}
          onOpenChange={setImportOpen}
          onAddItem={onAddItem}
        />
      )}
    </div>
  );
}
