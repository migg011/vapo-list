import React from 'react';
import RelatorioFinanceiro from '@/components/RelatorioFinanceiro/RelatorioFinanceiro';
import CabecalhoSecundario from '@/components/CabecalhoSecundario/CabecalhoSecundario';
import type { ResultadoDaListaDeCompras } from '@/components/AplicacaoDeCompras/tipos';
import styles from '@/components/AplicacaoDeCompras/AplicacaoDeCompras.module.css';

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