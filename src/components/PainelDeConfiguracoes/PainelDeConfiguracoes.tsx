import { FileDown, Sun, Moon, Monitor, X, RotateCcw } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import styles from './PainelDeConfiguracoes.module.css';

interface PropsDoPainelDeConfiguracoes {
  itemsCount: number;
  onResetPreferences: () => void;
  onExportPDF: () => void;
  categories: Array<{ id: string; name: string; color: string }>;
  onRemoveCategory: (id: string) => void;
}

export default function PainelDeConfiguracoes({
  itemsCount,
  onResetPreferences,
  onExportPDF,
  categories,
  onRemoveCategory,
}: PropsDoPainelDeConfiguracoes) {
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