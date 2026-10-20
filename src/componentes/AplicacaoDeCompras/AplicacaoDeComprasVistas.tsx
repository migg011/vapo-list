import React from 'react';
import TelaDeFinalizarMes from '@/componentes/TelaDeFinalizarMes/TelaDeFinalizarMes';
import ResumoDoAno from '@/componentes/ResumoDoAno/ResumoDoAno';
import PainelDeConfiguracoes from '@/componentes/PainelDeConfiguracoes/PainelDeConfiguracoes';
import CabecalhoSecundario from '@/componentes/CabecalhoSecundario/CabecalhoSecundario';
import type { ResultadoDaListaDeCompras } from '@/componentes/AplicacaoDeCompras/tipos';
import styles from '@/componentes/AplicacaoDeCompras/AplicacaoDeCompras.module.css';
import { STATUS_DO_ITEM } from '@/constantes/categorias';

interface PropsDaAplicacaoDeComprasFinalizacao {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onCartClick: () => void;
  onFinalizeMonth: (monthKey?: string) => void;
  onRemoveRecord: (id: string) => void;
}

export function AplicacaoDeComprasFinalizacao({
  list,
  onMenuClick,
  onCartClick,
  onFinalizeMonth,
  onRemoveRecord,
}: PropsDaAplicacaoDeComprasFinalizacao) {
  const pendingCount = list.itens.filter((it) => it.status === STATUS_DO_ITEM.PENDENTE).length;

  return (
    <div className={styles.secondaryContainer}>
      <CabecalhoSecundario
        title="Fechar Mês"
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
      />
      <div className={styles.secondaryContent}>
        <TelaDeFinalizarMes
          history={list.historico}
          onFinalizeCurrentMonth={onFinalizeMonth}
          onRemoveRecord={onRemoveRecord}
          estaFinalizando={list.estaFinalizando}
          pendingCount={pendingCount}
        />
      </div>
    </div>
  );
}

interface PropsDaAplicacaoDeComprasAno {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onCartClick: () => void;
  yearSelected: number;
  onYearChange: (year: number) => void;
}

export function AplicacaoDeComprasAno({
  list,
  onMenuClick,
  onCartClick,
  yearSelected,
  onYearChange,
}: PropsDaAplicacaoDeComprasAno) {
  const yearSummary = list.obterResumoDoAno(yearSelected);
  const availableYears = Array.from(
    new Set(list.historico.map((h) => Number(h.id.slice(0, 4)))),
  ).sort((a, b) => b - a);
  const yearsForSelect = availableYears.length > 0 ? availableYears : [yearSelected];

  return (
    <div className={styles.secondaryContainer}>
      <CabecalhoSecundario
        title="Resumo Anual"
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
      />
      <div className={styles.secondaryContent}>
        <ResumoDoAno
          summary={yearSummary}
          availableYears={yearsForSelect}
          onChangeYear={onYearChange}
        />
      </div>
    </div>
  );
}

interface PropsDaAplicacaoDeComprasConfiguracoes {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onCartClick: () => void;
  onResetCustomCategories: () => void;
  onExportPDF: () => void;
  onRemoveCategory: (id: string) => void;
}

export function AplicacaoDeComprasConfiguracoes({
  list,
  onMenuClick,
  onCartClick,
  onResetCustomCategories,
  onExportPDF,
  onRemoveCategory,
}: PropsDaAplicacaoDeComprasConfiguracoes) {
  const categoriasCustomizadas = list.categorias.filter(
    (c) =>
      ![
        'hortifruti',
        'laticinios',
        'mercearia',
        'limpeza',
        'higiene',
        'bebidas',
        'outros',
      ].includes(c.id),
  );

  return (
    <div className={styles.secondaryContainer}>
      <CabecalhoSecundario
        title="Configurações"
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
      />
      <div className={styles.secondaryContent}>
        <PainelDeConfiguracoes
          itemsCount={list.itens.length}
          onResetPreferences={onResetCustomCategories}
          onExportPDF={onExportPDF}
          categories={categoriasCustomizadas}
          onRemoveCategory={onRemoveCategory}
        />
      </div>
    </div>
  );
}