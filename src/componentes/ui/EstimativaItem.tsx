import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import { RotuloHonestidade } from "@/componentes/ui/RotuloHonestidade";
import type { EstimativaDoItem } from "@/servicos/analises/estimativaDaLista";
import estilos from "./EstimativaItem.module.css";

export interface PropsDaEstimativaItem {
  estimativa: EstimativaDoItem | null;
}

/**
 * ESTIMATIVA É DERIVED STATE — NUNCA PERSISTIDA.
 *
 * Dica visual ao lado do preço do item (US-21). É só leitura: não tem input,
 * `value`, `onChange` nem `ref` — jamais preenche o preço à força. Sem base,
 * não renderiza nada (nem "R$ 0,00").
 */
export function EstimativaItem({ estimativa }: PropsDaEstimativaItem) {
  if (!estimativa || !estimativa.precoMediano) return null;

  return (
    <span className={estilos.dica}>
      <span className={estilos.valor}>
        ≈ {formatarMoeda(estimativa.precoMediano)}/un
      </span>
      <RotuloHonestidade
        contagem={estimativa.contagem ?? 0}
        escopoUsado={estimativa.escopoUsado ?? "todasLojas"}
        dataMaisRecente={estimativa.dataMaisRecente ?? ""}
        nomeDaLoja={estimativa.nomeDaLoja}
        faixaMinima={estimativa.faixa?.min}
        faixaMaxima={estimativa.faixa?.max}
      />
      {estimativa.degradacao === "ultimaVez" && (
        <span className={estilos.badge}>como da última vez</span>
      )}
      {estimativa.degradacao === "mediana" && (
        <span className={estilos.badge}>
          mediana de {estimativa.contagem ?? 0} compras
        </span>
      )}
    </span>
  );
}

export default EstimativaItem;
