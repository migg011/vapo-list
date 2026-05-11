import { Save, Download, Trash2, FileDown, Sun, Moon, Monitor, X, RotateCcw } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import styles from './SettingsPanel.module.css';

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

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  return (
    <section className={styles.section}>
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>Tema</h3>
          <p className={styles.cardDescription}>Escolha o esquema de cores do aplicativo.</p>
        </div>
        <div className={styles.themeButtons}>
          {[
            { value: 'light', label: 'Claro', icon: Sun },
            { value: 'dark', label: 'Escuro', icon: Moon },
            { value: 'system', label: 'Sistema', icon: Monitor },
          ].map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              className={`${styles.themeBtn} ${theme === value ? styles.themeBtnActive : ''}`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>Lista Base (template permanente)</h3>
          <p className={styles.cardDescription}>
            Salve sua lista atual como modelo. Depois você pode recarregá-la a qualquer momento.
          </p>
          <p className={styles.cardMeta}>
            Status atual: <strong>{baseListCount}</strong> {baseListCount === 1 ? 'item salvo' : 'itens salvos'} na base.
          </p>
        </div>
        <div className={styles.buttonGroup}>
          <button
            type="button"
            onClick={onSaveAsBase}
            disabled={itemsCount === 0}
            className={styles.primaryBtn}
          >
            <Save className="h-4 w-4" />
            Salvar lista atual como base
          </button>
          <button
            type="button"
            onClick={onLoadFromBase}
            disabled={baseListCount === 0}
            className={styles.secondaryBtn}
          >
            <Download className="h-4 w-4" />
            Carregar da base
          </button>
        </div>
        {baseListCount > 0 && (
          <button
            type="button"
            onClick={onClearBase}
            className={styles.dangerLink}
          >
            <Trash2 className="h-3 w-3" />
            Limpar lista base
          </button>
        )}
      </div>

      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>Exportar</h3>
          <p className={styles.cardDescription}>
            Gere um PDF profissional da sua lista atual com tabela completa, quantidades, preços e total gasto.
          </p>
        </div>
        <button
          type="button"
          onClick={onExportPDF}
          disabled={itemsCount === 0}
          className={styles.primaryBtn}
        >
          <FileDown className="h-4 w-4" />
          Exportar para PDF
        </button>
      </div>

      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>Categorias Customizadas</h3>
          <p className={styles.cardDescription}>Gerencie as categorias que você criou.</p>
        </div>
        {categories.length === 0 ? (
          <p className={styles.emptyText}>Nenhuma categoria customizada ainda.</p>
        ) : (
          <div className={styles.categoryList}>
            {categories.map((cat) => (
              <div key={cat.id} className={styles.categoryItem}>
                <div className={styles.categoryInfo}>
                  <span
                    className={styles.categoryDot}
                    style={{ background: cat.color }}
                    aria-hidden
                  />
                  <span className={styles.categoryName}>{cat.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveCategory(cat.id)}
                  title="Remover categoria"
                  className={styles.categoryRemove}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className={styles.cardDivider}>
          <p className={styles.resetInfo}>
            Limpa o aprendizado de categorias (modelo usado para sugerir seções). Não apaga itens da lista.
          </p>
          <button
            type="button"
            onClick={onResetPreferences}
            className={styles.secondaryBtn}
          >
            <RotateCcw className="h-4 w-4" />
            Resetar categorias aprendidas
          </button>
        </div>
      </div>
    </section>
  );
}