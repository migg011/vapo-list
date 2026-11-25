import React, { useMemo } from 'react';
import TelaDeFinalizarMes from '@/componentes/TelaDeFinalizarMes/TelaDeFinalizarMes';
import ResumoDoAno from '@/componentes/ResumoDoAno/ResumoDoAno';
import PainelDeConfiguracoes from '@/componentes/PainelDeConfiguracoes/PainelDeConfiguracoes';
import CabecalhoSecundario from '@/componentes/CabecalhoSecundario/CabecalhoSecundario';
import type { ResultadoDaListaDeCompras } from '@/componentes/AplicacaoDeCompras/tipos';
import styles from '@/componentes/AplicacaoDeCompras/AplicacaoDeCompras.module.css';
import { ROTULO_POR_ID_DE_CATEGORIA, STATUS_DO_ITEM } from '@/constantes/categorias';
import type { PedidoDeCorrespondencia } from '@/servicos/analises/correspondenciasDaCompra';
import type { MapaDeApelidos } from '@/servicos/salas/apelidosDeProduto';

interface PropsDaAplicacaoDeComprasFinalizacao {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onCartClick: () => void;
  onFinalizeMonth: (monthKey?: string) => void;
  onRemoveRecord?: (id: string) => void;
  children?: React.ReactNode;
  apelidos?: MapaDeApelidos;
  ocupado?: boolean;
  aoAlterarCorrespondencia?: (pedido: PedidoDeCorrespondencia) => Promise<void>;
  aoEsquecerApelido?: (chaveFiscal: string) => Promise<void>;
}

export function AplicacaoDeComprasFinalizacao({
  list,
  onMenuClick,
  onCartClick,
  onFinalizeMonth,
  onRemoveRecord,
  children,
  apelidos,
  ocupado = false,
  aoAlterarCorrespondencia,
  aoEsquecerApelido,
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
        {children}
        <TelaDeFinalizarMes
          history={list.historico}
          onFinalizeCurrentMonth={onFinalizeMonth}
          onRemoveRecord={onRemoveRecord}
          estaFinalizando={list.estaFinalizando}
          pendingCount={pendingCount}
          apelidos={apelidos}
          ocupado={ocupado}
          aoAlterarCorrespondencia={aoAlterarCorrespondencia}
          aoEsquecerApelido={aoEsquecerApelido}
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
  // A vista refaz o cálculo a cada render do orquestrador; os insumos
  // reais são o callback (useCallback no hook de histórico) + o ano —
  // derivar aqui evita re-somar o histórico inteiro em render à toa.
  const { obterResumoDoAno, historico } = list;
  const yearSummary = useMemo(
    () => obterResumoDoAno(yearSelected),
    [obterResumoDoAno, yearSelected],
  );
  const availableYears = useMemo(
    () =>
      Array.from(
        new Set(historico.map((h) => Number(h.id.slice(0, 4)))),
      ).sort((a, b) => b - a),
    [historico],
  );
  const yearsForSelect = useMemo(
    () => (availableYears.length > 0 ? availableYears : [yearSelected]),
    [availableYears, yearSelected],
  );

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
    (categoria) => !ROTULO_POR_ID_DE_CATEGORIA.has(categoria.id),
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
