import estilos from "@/componentes/TotalEstimadoLista/TotalEstimadoLista.module.css";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import type { EstimativaDaLista } from "@/servicos/analises/estimativaDaLista";

interface PropsDoTotalEstimadoLista {
  estimativa: EstimativaDaLista;
}

function descreverContagem(quantidade: number): string {
  return `${quantidade} ${quantidade === 1 ? "item com base" : "itens com base"}`;
}

function descreverSemBase(quantidade: number): string {
  return `${quantidade} sem base`;
}

/**
 * Total estimado da lista (US-19). Só renderiza quando há pelo menos um item
 * com base de preço: sem base, a tela não inventa um "R$ 0,00".
 */
export function TotalEstimadoLista({ estimativa }: PropsDoTotalEstimadoLista) {
  if (estimativa.itensComEstimativa === 0) return null;

  return (
    <div className={estilos.painel} aria-live="polite">
      <p className={estilos.linha}>
        <span className={estilos.valor}>
          ≈ {formatarMoeda(estimativa.totalEstimado)}
        </span>
        <span className={estilos.contadores}>
          {descreverContagem(estimativa.itensComEstimativa)}
          {" · "}
          {descreverSemBase(estimativa.itensSemEstimativa)}
        </span>
      </p>
    </div>
  );
}

export default TotalEstimadoLista;
