import estilos from "@/componentes/TotalEstimadoLista/TotalEstimadoLista.module.css";
import { RotuloHonestidade } from "@/componentes/ui/RotuloHonestidade";
import { Badge } from "@/componentes/ui/badge";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import {
  resumirRotuloDaEstimativa,
  type EstimativaDaLista,
} from "@/servicos/analises/estimativaDaLista";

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
 *
 * Toda estimativa vem acompanhada do `RotuloHonestidade` (US-20) — a regra do
 * épico é que nenhuma tela mostre o número sem dizer em que ele se baseia.
 */
export function TotalEstimadoLista({ estimativa }: PropsDoTotalEstimadoLista) {
  if (estimativa.itensComEstimativa === 0) return null;

  const rotulo = resumirRotuloDaEstimativa(estimativa);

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
      {rotulo && (
        <p className={estilos.rotuloLinha}>
          <RotuloHonestidade {...rotulo} />
        </p>
      )}
      {estimativa.degradacao === "ultimaVez" && (
        <div className={estilos.badgeLinha}>
          <Badge variant="outline">como da última vez</Badge>
        </div>
      )}
      {estimativa.degradacao === "mediana" && (
        <div className={estilos.badgeLinha}>
          <Badge>
            mediana de {estimativa.itensComEstimativa}{" "}
            {estimativa.itensComEstimativa === 1 ? "item" : "itens"}
          </Badge>
        </div>
      )}
    </div>
  );
}

export default TotalEstimadoLista;
