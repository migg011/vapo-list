import React from 'react';
import RelatorioFinanceiro from '@/componentes/RelatorioFinanceiro/RelatorioFinanceiro';
import CabecalhoSecundario from '@/componentes/CabecalhoSecundario/CabecalhoSecundario';
import type { ResultadoDaListaDeCompras } from '@/componentes/AplicacaoDeCompras/tipos';
import styles from '@/componentes/AplicacaoDeCompras/AplicacaoDeCompras.module.css';

interface PropsDaAplicacaoDeComprasRelatorio {
  list: ResultadoDaListaDeCompras;
  onMenuClick: () => void;
  onCartClick: () => void;
}

export function AplicacaoDeComprasRelatorio({
  list,
  onMenuClick,
  onCartClick,
}: PropsDaAplicacaoDeComprasRelatorio) {
  return (
    <div className={styles.secondaryContainer}>
      <CabecalhoSecundario
        title="Relatório Financeiro"
        onMenuClick={onMenuClick}
        onCartClick={onCartClick}
      />
      <div className={styles.secondaryContent}>
        <RelatorioFinanceiro
          stats={list.estatisticas}
          relatoriosPorCategoria={list.relatoriosPorCategoria}
        />
      </div>
    </div>
  );
}