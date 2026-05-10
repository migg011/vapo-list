import { Save, Download, Trash2, FileDown, Sun, Moon, Monitor, X, RotateCcw } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import SecondaryHeader from '../Header/SecondaryHeader';
import { useShoppingAppState } from '@/components/ShoppingApp/useShoppingAppState';

const settingsCardClass =
  'rounded-xl border border-border bg-card p-4 shadow-sm space-y-3';

interface SettingsPanelProps {
  baseListCount: number;
  itemsCount: number;
  onSaveAsBase: () => void;
  onLoadFromBase: () => void;
  onClearBase: () => void;
  onResetPreferences: () => void;
  onExportPDF: () => void;
  categories: Array<{ id: string; name: string; color: string }>;
  onRemoveCategory: (id: string) => void;
}

export default function SettingsPanel({
  baseListCount,
  itemsCount,
  onSaveAsBase,
  onLoadFromBase,
  onClearBase,
  onResetPreferences,
  onExportPDF,
  categories,
  onRemoveCategory,
}: SettingsPanelProps) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const state = useShoppingAppState();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  return (
    <section className="px-4 pb-24 pt-2 space-y-4">
      <SecondaryHeader
        title="Configurações"
        onMenuClick={() => state.sidebar.setOpen(true)}
        onCartClick={() => state.views.set('list')}
      />

      {/* Tema */}
      <div className={settingsCardClass}>
        <div>
          <h3 className="font-semibold">Tema</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Escolha o esquema de cores do aplicativo.
          </p>
        </div>
        <div className="flex gap-2">
          {[
            { value: 'light', label: 'Claro', icon: Sun },
            { value: 'dark', label: 'Escuro', icon: Moon },
            { value: 'system', label: 'Sistema', icon: Monitor },
          ].map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              className={`flex-1 rounded-lg px-3 py-2.5 flex items-center justify-center gap-2 transition-colors text-sm font-medium ${
                theme === value
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-background hover:bg-muted'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista Base */}
      <div className={settingsCardClass}>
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
      <div className={settingsCardClass}>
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

      {/* Categorias customizadas + reset do aprendizado (diferente de “Zerar lista” na tela principal) */}
      <div className={settingsCardClass}>
        <div>
          <h3 className="font-semibold">Categorias Customizadas</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Gerencie as categorias que você criou. As categorias padrão não podem ser removidas.
          </p>
        </div>
        {categories.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma categoria customizada ainda.</p>
        ) : (
          <div className="space-y-2">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 p-2 rounded-lg bg-muted/50 border"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ background: cat.color }}
                    aria-hidden
                  />
                  <span className="text-sm font-medium">{cat.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveCategory(cat.id)}
                  title="Remover categoria"
                  className="p-1 rounded hover:bg-destructive/20 text-destructive transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
          <p className="text-xs text-muted-foreground mb-2">
            Limpa o aprendizado de categorias (modelo usado para sugerir seções). Não apaga itens
            da lista; use &quot;Zerar lista manualmente&quot; na tela principal para isso.
          </p>
          <button
            type="button"
            onClick={onResetPreferences}
            className="w-full rounded-lg px-3 py-2.5 flex items-center justify-center gap-2 border border-slate-200 bg-secondary text-secondary-foreground hover:opacity-90 dark:border-slate-700 dark:bg-slate-800 transition-colors text-sm font-medium"
          >
            <RotateCcw className="h-4 w-4" />
            Resetar categorias aprendidas
          </button>
        </div>
      </div>
    </section>
  );
}
