import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/componentes/ui/sheet';
import { ShoppingCart, FileBarChart2, Settings, FileDown, CalendarRange, Copy, LogOut, Trash2, CalendarDays, CircleCheck as CheckCircle, RotateCcw, Eraser, CheckSquare, Users } from 'lucide-react';
import { formatarMes } from '@/utilitarios/formatacao/mes';
import GerenciadorDeSalas from '@/componentes/GerenciadorDeSalas/GerenciadorDeSalas';
import type { SalaDoIndice } from '@/servicos/salas/indiceDeSalas';
import type { AppView } from '@/componentes/AplicacaoDeCompras/useEstadoDaAplicacao';

export type SidebarView = AppView;

interface PropsDaBarraLateral {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: SidebarView;
  onNavigate: (view: SidebarView) => void;
  onExportPDF: () => void;
  listId?: string;
  onCopyCode?: () => void;
  onDeleteList?: () => void;
  onLeaveList?: () => void;
  ehDono?: boolean;
  ownerName?: string | null;
  onResetItems?: () => void;
  onClearAllItems?: () => void;
  onMarkAllBought?: () => void;
  salas: SalaDoIndice[];
  onTrocarDeSala: (idDaSala: string) => void;
  onRenomearSala: (idDaSala: string, rotulo: string) => void;
  onAbrirDialogoNovaSala: () => void;
}

const NAV_ITEMS: Array<{ id: SidebarView; label: string; Icon: typeof ShoppingCart }> = [
  { id: 'list', label: 'Lista', Icon: ShoppingCart },
  { id: 'participantes', label: 'Participantes', Icon: Users },
  { id: 'report', label: 'Relatório', Icon: FileBarChart2 },
  { id: 'finalize', label: 'Fechar Mês', Icon: CheckCircle },
  { id: 'year', label: 'Resumo Anual', Icon: CalendarRange },
  { id: 'settings', label: 'Configurações', Icon: Settings },
];

export default function BarraLateral({ open, onOpenChange, current, onNavigate, onExportPDF, listId, onCopyCode, onDeleteList, onLeaveList, ehDono, ownerName, onResetItems, onClearAllItems, onMarkAllBought, salas, onTrocarDeSala, onRenomearSala, onAbrirDialogoNovaSala }: PropsDaBarraLateral) {
  const handleExit = () => {
    onOpenChange(false);
    if (ehDono) {
      onDeleteList?.();
    } else {
      onLeaveList?.();
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[280px] p-0 bg-background flex flex-col overflow-y-auto data-[state=open]:duration-200 data-[state=closed]:duration-150 data-[state=open]:motion-reduce:animate-none data-[state=closed]:motion-reduce:animate-none">
        <SheetHeader className="p-6 pb-4 border-b">
          <SheetTitle className="text-lg">Menu</SheetTitle>
        </SheetHeader>

        {listId && (
          <div className="px-4 py-3 border-b bg-muted/30 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">Sala</span>
                <button type="button" onClick={onCopyCode} className="text-sm font-mono font-bold text-foreground inline-flex items-center gap-1.5 hover:text-primary transition-colors text-left" title="Copiar código">
                  <span className="truncate">{listId}</span>
                  <Copy className="h-3 w-3 shrink-0" />
                </button>
                {ownerName && (
                  <span className="text-xs text-muted-foreground mt-0.5">
                    {ehDono ? 'Sua lista' : `Lista de ${ownerName}`}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleExit}
                title={ehDono ? "Excluir lista" : "Sair da sala"}
                aria-label={ehDono ? "Excluir lista" : "Sair da sala"}
                className="p-2 rounded-md hover:bg-muted text-muted-foreground hover:text-destructive transition-colors shrink-0"
              >
                {ehDono ? <Trash2 className="h-4 w-4" /> : <LogOut className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground capitalize">
              <CalendarDays className="h-3.5 w-3.5" />
              <span>{formatarMes()}</span>
            </div>
          </div>
        )}

        <GerenciadorDeSalas
          salas={salas}
          idDaSalaAtiva={listId ?? null}
          onTrocarDeSala={onTrocarDeSala}
          onRenomearSala={onRenomearSala}
          onAbrirDialogoNovaSala={onAbrirDialogoNovaSala}
        />

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = current === id;
            return (
              <button key={id} type="button" onClick={() => { onNavigate(id); onOpenChange(false); }}
                className={`w-full text-left rounded-lg px-3 py-2.5 flex items-center gap-3 transition-colors ${active ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/60 text-foreground'}`}>
                <Icon className="h-4 w-4 shrink-0" />
                <span className="text-sm font-medium">{label}</span>
              </button>
            );
          })}

          {(onMarkAllBought || onResetItems || onClearAllItems) && (
            <div className="pt-3 mt-3 border-t border-border space-y-1">
              <p className="px-3 py-1 text-[10px] uppercase tracking-wider font-bold text-muted-foreground/70">
                Ações da lista
              </p>
              {onMarkAllBought && (
                <button
                  type="button"
                  onClick={() => { onMarkAllBought(); onOpenChange(false); }}
                  className="w-full text-left rounded-lg px-3 py-2.5 flex items-center gap-3 transition-colors hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-500"
                >
                  <CheckSquare className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-medium">Marcar toda a lista como comprada</span>
                </button>
              )}
              {onResetItems && (
                <button
                  type="button"
                  onClick={() => { onResetItems(); onOpenChange(false); }}
                  className="w-full text-left rounded-lg px-3 py-2.5 flex items-center gap-3 transition-colors hover:bg-muted/60 text-muted-foreground"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-medium">Desmarcar todos</span>
                </button>
              )}
              {onClearAllItems && (
                <button
                  type="button"
                  onClick={() => { onClearAllItems(); onOpenChange(false); }}
                  className="w-full text-left rounded-lg px-3 py-2.5 flex items-center gap-3 transition-colors hover:bg-destructive/10 text-destructive"
                >
                  <Eraser className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-medium">Excluir todos os itens</span>
                </button>
              )}
            </div>
          )}
        </nav>

        <div className="p-3 border-t">
          <button type="button" onClick={() => { onExportPDF(); onOpenChange(false); }} className="w-full rounded-lg px-3 py-3 flex items-center gap-3 bg-primary text-primary-foreground hover:opacity-90 transition-opacity">
            <FileDown className="h-5 w-5" />
            <span className="text-sm font-medium">Exportar para PDF</span>
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
