import { calcularSubtotalDoItem } from "@/servicos/analises/calculos";
import type { ItemDoHistorico, NotaFiscalDoHistorico } from "@/tipos";
import { formatarData } from "@/utilitarios/formatacao/data";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import { formatarQuantidade } from "@/utilitarios/formatacao/quantidade";
import estilos from "./CompraImutavel.module.css";

export interface PropsDaCompraImutavel {
  nota: NotaFiscalDoHistorico;
  /** Itens fiscais da nota (nome da nota, qty, preço). */
  itens: readonly ItemDoHistorico[];
}

/**
 * Visão somente-leitura de uma compra fechada (US-05).
 *
 * A compra é um retrato do passado: não há edição, exclusão nem ajuste de
 * quantidade/preço. A conferência com a lista planejada vive em outro
 * componente (`ComparacaoDaCompra`), porque ela é a única parte mutável.
 */
export function CompraImutavel({ nota, itens }: PropsDaCompraImutavel) {
  const quando = nota.dataDeEmissao ? formatarData(nota.dataDeEmissao) : null;
  const onde = nota.nomeDaLoja ?? null;

  return (
    <section aria-label="Compra realizada" className={estilos.compra}>
      <header className={estilos.cabecalho}>
        <h3 className={estilos.titulo}>Compra realizada</h3>
        {(quando || onde) && (
          <p className={estilos.contexto}>
            {quando ? `em ${quando}` : ""}
            {quando && onde ? " " : ""}
            {onde ? `na ${onde}` : ""}
          </p>
        )}
      </header>

      <table className={estilos.tabela}>
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">Qtd.</th>
            <th scope="col">Preço unit.</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {itens.length === 0 ? (
            <tr>
              <td colSpan={4} className={estilos.vazio}>
                Os itens fiscais desta nota não foram guardados.
              </td>
            </tr>
          ) : (
            itens.map((item) => (
              <tr key={item.id}>
                <td className={estilos.nome}>{item.name}</td>
                <td className={estilos.numero}>{formatarQuantidade(item.qty)}</td>
                <td className={estilos.numero}>{formatarMoeda(item.price ?? 0)}</td>
                <td className={estilos.numero}>{formatarMoeda(calcularSubtotalDoItem(item))}</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3} className={estilos.rotuloDoTotal}>
              Total da nota
            </th>
            <td className={estilos.total} aria-label={`Total da nota ${formatarMoeda(nota.total)}`}>
              {formatarMoeda(nota.total)}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

export default CompraImutavel;
