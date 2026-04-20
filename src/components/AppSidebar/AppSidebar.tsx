import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { ShoppingCart, FileBarChart2, Settings, FileDown, History, CalendarRange } from 'lucide-react';

export type SidebarView = 'list' | 'report' | 'history' | 'year' | 'settings';

interface AppSidebarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: SidebarView;
  onNavigate: (view: SidebarView) => void;
  onExportPDF: () => void;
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
}: AppSidebarProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[280px] p-0 bg-background flex flex-col">
        <SheetHeader className="p-6 pb-4 border-b">
          <SheetTitle className="text-xl">Lista de Compras 🛒</SheetTitle>
          <SheetDescription>Navegue entre as seções do app</SheetDescription>
        </SheetHeader>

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
