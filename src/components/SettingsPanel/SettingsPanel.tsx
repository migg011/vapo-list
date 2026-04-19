import { Save, Download, Trash2, Sparkles, FileDown } from 'lucide-react';

interface SettingsPanelProps {
  baseListCount: number;
  itemsCount: number;
  onSaveAsBase: () => void;
  onLoadFromBase: () => void;
  onClearBase: () => void;
  onResetPreferences: () => void;
  onExportPDF: () => void;
}

export default function SettingsPanel({
  baseListCount,
  itemsCount,
  onSaveAsBase,
  onLoadFromBase,
  onClearBase,
  onResetPreferences,
  onExportPDF,
}: SettingsPanelProps) {
  return (
    <section className="px-4 pb-24 pt-2 space-y-4">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">Configurações</h2>
        <p className="text-sm text-muted-foreground">
          Gerencie sua lista base e preferências de categorização.
        </p>
      </header>

      {/* Lista Base */}
      <div className="rounded-xl border bg-card p-4 shadow-sm space-y-3">
        <div>
          <h3 className="font-semibold">Lista Base (template permanente)</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Salve sua lista atual como modelo. Depois você pode recarregá-la a
            qualquer momento — útil para a "lista do mês" ou compras recorrentes.
          </p>
          <p className="text-xs text-muted-foreground mt-2">
            Status atual: <strong>{baseListCount}</strong>{' '}
            {baseListCount === 1 ? 'item salvo' : 'itens salvos'} na base.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={onSaveAsBase}
            disabled={itemsCount === 0}
            className="flex-1 rounded-lg px-3 py-2.5 flex items-center justify-center gap-2 bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity text-sm font-medium"
          >
            <Save className="h-4 w-4" />
            Salvar lista atual como base
          </button>
          <button
            type="button"
            onClick={onLoadFromBase}
            disabled={baseListCount === 0}
            className="flex-1 rounded-lg px-3 py-2.5 flex items-center justify-center gap-2 border bg-background hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-sm font-medium"
          >
            <Download className="h-4 w-4" />
            Carregar da base
          </button>
        </div>

        {baseListCount > 0 && (
          <button
            type="button"
            onClick={onClearBase}
            className="text-xs text-destructive hover:underline flex items-center gap-1"
          >
            <Trash2 className="h-3 w-3" />
            Limpar lista base
          </button>
        )}
      </div>

      {/* Exportação */}
      <div className="rounded-xl border bg-card p-4 shadow-sm space-y-3">
        <div>
          <h3 className="font-semibold">Exportar</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Gere um PDF profissional da sua lista atual com tabela completa,
            quantidades, preços e total gasto.
          </p>
        </div>
        <button
          type="button"
          onClick={onExportPDF}
          disabled={itemsCount === 0}
          className="w-full rounded-lg px-3 py-2.5 flex items-center justify-center gap-2 bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity text-sm font-medium"
        >
          <FileDown className="h-4 w-4" />
          Exportar para PDF
        </button>
      </div>

      {/* Categorização */}
      <div className="rounded-xl border bg-card p-4 shadow-sm space-y-3">
        <div>
          <h3 className="font-semibold">Categorização Inteligente</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Quando você muda manualmente a categoria de um item, o app aprende
            essa escolha e usa nas próximas adições. Limpe se quiser começar do
            zero.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetPreferences}
          className="w-full rounded-lg px-3 py-2.5 flex items-center justify-center gap-2 border bg-background hover:bg-muted transition-colors text-sm font-medium"
        >
          <Sparkles className="h-4 w-4" />
          Resetar categorias aprendidas
        </button>
      </div>
    </section>
  );
}
