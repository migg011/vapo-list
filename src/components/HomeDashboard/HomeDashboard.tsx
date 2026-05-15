import { ChevronRight, Upload, BarChart3, CalendarCheck, History, FileDown } from 'lucide-react';
import { formatBRL } from '@/utils/formatting/formatCurrency';
import type { ShoppingStats } from '@/types';
import type { ParsedItem } from '@/lib/parseSimpleList';
import { ImportListModal } from '@/components/ImportListModal';
import { useState } from 'react';

interface QuickAction {
  id: string;
  label: string;
  Icon: typeof Upload;
  onClick?: () => void;
  disabled?: boolean;
}

interface HomeDashboardProps {
  stats: ShoppingStats;
  onAddItem?: (item: ParsedItem) => Promise<void>;
  onReportClick: () => void;
  onFinalizeClick?: () => void;
  onHistoryClick: () => void;
  onExportPDF: () => void;
}

export function HomeDashboard({
  stats,
  onAddItem,
  onReportClick,
  onFinalizeClick,
  onHistoryClick,
  onExportPDF,
}: HomeDashboardProps) {
  const [importOpen, setImportOpen] = useState(false);

  const actions: QuickAction[] = [
    { id: 'import', label: 'Importar', Icon: Upload, onClick: onAddItem ? () => setImportOpen(true) : undefined, disabled: !onAddItem },
    { id: 'report', label: 'Relatório', Icon: BarChart3, onClick: onReportClick },
    { id: 'finalize', label: 'Fechar Mês', Icon: CalendarCheck, onClick: onFinalizeClick },
    { id: 'history', label: 'Histórico', Icon: History, onClick: onHistoryClick },
    { id: 'pdf', label: 'Exportar PDF', Icon: FileDown, onClick: onExportPDF },
  ];

  const progressPct = Math.round(stats.progress * 100);

  return (
    <div className="px-4 -mt-3 relative z-10 space-y-3">
      {/* Métricas compactas */}
      <div className="bg-card border border-border/60 rounded-2xl shadow-[0_4px_16px_-4px_hsl(0_0%_0%/0.06)] p-3.5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              No carrinho
            </p>
            <p className="text-xl font-extrabold text-foreground tracking-tight tabular-nums leading-none mt-1">
              {formatBRL(stats.spent)}
            </p>
          </div>
          <div className="text-right min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              Projetado
            </p>
            <p className="text-sm font-bold text-muted-foreground tabular-nums leading-none mt-1">
              {formatBRL(stats.projected)}
            </p>
          </div>
        </div>

        {/* Barra de progresso */}
        <div className="mt-3 h-1 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-primary to-primary/80 rounded-full transition-all duration-500"
            style={{ width: `${Math.max(progressPct, 2)}%` }}
          />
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
      </div>

      {/* Grid de ações rápidas */}
      <div className="grid grid-cols-4 gap-2">
        {actions.slice(0, 4).map(({ id, label, Icon, onClick, disabled }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            disabled={disabled}
            className="group flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-card border border-border/50 hover:border-primary/30 hover:bg-primary/5 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
          >
            <div className="w-9 h-9 rounded-xl bg-primary/10 group-hover:bg-primary/15 flex items-center justify-center transition-colors">
              <Icon className="h-[18px] w-[18px] text-primary" strokeWidth={2} />
            </div>
            <span className="text-[10.5px] font-semibold text-foreground tracking-tight text-center leading-tight">
              {label}
            </span>
          </button>
        ))}
      </div>

      {/* Atalho relatório completo (chevron card) */}
      <button
        type="button"
        onClick={onReportClick}
        className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-gradient-to-r from-primary/5 to-primary/10 border border-primary/15 hover:from-primary/10 hover:to-primary/15 transition-all group"
      >
        <span className="text-[12.5px] font-semibold text-foreground/80 tracking-tight">
          Ver relatório completo deste mês
        </span>
        <ChevronRight className="h-4 w-4 text-primary group-hover:translate-x-0.5 transition-transform" />
      </button>

      {onAddItem && (
        <ImportListModal
          isOpen={importOpen}
          onOpenChange={setImportOpen}
          onAddItem={onAddItem}
        />
      )}
    </div>
  );
}
