import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { ShoppingCart, FileBarChart2, Settings, FileDown, History, CalendarRange, Copy, LogOut, CalendarDays } from 'lucide-react';
import { formatMonth } from '../../utils/dateUtils';

export type SidebarView = 'list' | 'report' | 'history' | 'year' | 'settings';

interface AppSidebarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: SidebarView;
  onNavigate: (view: SidebarView) => void;
  onExportPDF: () => void;
  listId?: string;
  onCopyCode?: () => void;
  onLeaveList?: () => void;
}

const NAV_ITEMS: Array<{ id: SidebarView; label: string; Icon: typeof ShoppingCart; desc: string }> = [
  { id: 'list', label: 'Lista Atual', Icon: ShoppingCart, desc: 'Sua lista de compras ativa' },
  { id: 'report', label: 'Relatório Financeiro', Icon: FileBarChart2, desc: 'Totais e resumo por categoria' },
  { id: 'history', label: 'Histórico Mensal', Icon: History, desc: 'Linha do tempo dos meses passados' },
  { id: 'year', label: 'Resumo Anual', Icon: CalendarRange, desc: 'Total do ano, ranking e mês de pico' },
  { id: 'settings', label: 'Configurações / Base', Icon: Settings, desc: 'Lista base e preferências' },
];

export default function AppSidebar({
  open,
  onOpenChange,
  current,
  onNavigate,
  onExportPDF,
  listId,
  onCopyCode,
  onLeaveList,
}: AppSidebarProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[280px] p-0 bg-background flex flex-col">
        <SheetHeader className="p-6 pb-4 border-b">
          <SheetTitle className="text-xl">Lista de Compras 🛒</SheetTitle>
          <SheetDescription>Navegue entre as seções do app</SheetDescription>
        </SheetHeader>

        {/* Contexto da sessão atual: código da sala + mês */}
        {(listId || true) && (
          <div className="px-4 py-3 border-b bg-muted/30 space-y-2">
            {listId && (
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">
                    Código da sala
                  </span>
                  <button
                    type="button"
                    onClick={onCopyCode}
                    className="text-sm font-mono font-bold text-foreground inline-flex items-center gap-1.5 hover:text-primary transition-colors text-left"
                    title="Copiar código"
                  >
                    <span className="truncate">{listId}</span>
                    <Copy className="h-3 w-3 shrink-0" />
                  </button>
                </div>
                {onLeaveList && (
                  <button
                    type="button"
                    onClick={() => {
                      onLeaveList();
                      onOpenChange(false);
                    }}
                    title="Sair desta lista"
                    aria-label="Sair da lista"
                    className="p-2 rounded-md hover:bg-muted text-muted-foreground hover:text-destructive transition-colors shrink-0"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center gap-2 text-xs text-muted-foreground capitalize">
              <CalendarDays className="h-3.5 w-3.5" />
              <span>{formatMonth()}</span>
            </div>
          </div>
        )}

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon, desc }) => {
            const active = current === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onNavigate(id);
                  onOpenChange(false);
                }}
                className={[
                  'w-full text-left rounded-lg px-3 py-3 flex items-start gap-3 transition-colors',
                  active
                    ? 'bg-accent text-accent-foreground'
                    : 'hover:bg-muted/60 text-foreground',
                ].join(' ')}
              >
                <Icon className="h-5 w-5 mt-0.5 shrink-0" />
                <span className="flex flex-col">
                  <span className="text-sm font-medium leading-tight">{label}</span>
                  <span className="text-xs text-muted-foreground leading-tight mt-0.5">
                    {desc}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t">
          <button
            type="button"
            onClick={() => {
              onExportPDF();
              onOpenChange(false);
            }}
            className="w-full rounded-lg px-3 py-3 flex items-center gap-3 bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <FileDown className="h-5 w-5" />
            <span className="text-sm font-medium">Exportar para PDF</span>
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
