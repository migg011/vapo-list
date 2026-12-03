import { useMemo } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { metadadosDaChaveDeAcesso } from "@/servicos/nfce/metadadosDaChave";
import type { NotaFiscalDoHistorico } from "@/tipos";
import { formatarChaveDeAcesso } from "@/utilitarios/formatacao/chaveDeAcesso";
import { formatarCnpj } from "@/utilitarios/formatacao/cnpj";
import { formatarData } from "@/utilitarios/formatacao/data";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import estilos from "./AbaMetadadosNota.module.css";

export interface PropsDaAbaMetadadosNota {
  nota: NotaFiscalDoHistorico;
  /** Cidade do emitente, quando o parser da SEFAZ a trouxer. */
  cidade?: string;
}

/**
 * Metadados de uma compra fechada (US-06): loja, CNPJ, local, data, total,
 *número de itens, chave copiável e link do portal da SEFAZ.
 *
 * Leitura pura — não grava nada. O que a nota não guardou cai na chave de
 * acesso; quando nem a chave segue o layout, a tela mostra o que existe.
 */
export function AbaMetadadosNota({ nota, cidade }: PropsDaAbaMetadadosNota) {
  const { showToast } = useAvisoSuperior();
  const metadados = useMemo(
    () => metadadosDaChaveDeAcesso(nota.chaveDeAcesso),
    [nota.chaveDeAcesso],
  );

  const cnpj = nota.cnpj ?? metadados?.cnpj;
  const uf = nota.uf ?? metadados?.uf;
  const dataDaCompra = nota.dataDeEmissao
    ? formatarData(nota.dataDeEmissao)
    : metadados?.mesDeEmissao;
  const local = [cidade, uf].filter(Boolean).join(" / ");
  // A UF gravada manda: se ela divergir da chave, o portal da chave não serve.
  const urlDaSefaz = uf && metadados?.uf === uf ? metadados.urlDeConsultaNaSefaz : undefined;
  const temDadosFiscais = Boolean(nota.nomeDaLoja || cnpj || local || dataDaCompra);

  async function copiarChave(): Promise<void> {
    if (!navigator.clipboard) {
      showToast("Não foi possível copiar a chave neste navegador.", "erro");
      return;
    }
    try {
      await navigator.clipboard.writeText(nota.chaveDeAcesso);
      showToast("Chave copiada", "sucesso", 2000);
    } catch (erro) {
      registrarDegradacao({
        modulo: "AbaMetadadosNota",
        mensagem: "Falha ao copiar a chave de acesso da nota.",
        causa: erro,
      });
      showToast("Não foi possível copiar a chave.", "erro");
    }
  }

  return (
    <div className={estilos.aba}>
      <dl className={estilos.lista}>
        {nota.nomeDaLoja && (
          <div className={estilos.campoLargo}>
            <dt className={estilos.rotulo}>Loja</dt>
            <dd className={estilos.valor}>{nota.nomeDaLoja}</dd>
          </div>
        )}
        {cnpj && (
          <div>
            <dt className={estilos.rotulo}>CNPJ</dt>
            <dd className={estilos.valor} title={cnpj}>
              {formatarCnpj(cnpj)}
            </dd>
          </div>
        )}
        {local && (
          <div>
            <dt className={estilos.rotulo}>Local</dt>
            <dd className={estilos.valor}>{local}</dd>
          </div>
        )}
        {dataDaCompra && (
          <div>
            <dt className={estilos.rotulo}>Data da compra</dt>
            <dd className={estilos.valor}>{dataDaCompra}</dd>
          </div>
        )}
        <div>
          <dt className={estilos.rotulo}>Total da nota</dt>
          <dd className={`${estilos.valor} ${estilos.numero}`}>{formatarMoeda(nota.total)}</dd>
        </div>
        <div>
          <dt className={estilos.rotulo}>Itens</dt>
          <dd className={`${estilos.valor} ${estilos.numero}`}>{nota.quantidadeDeItens}</dd>
        </div>
      </dl>

      {!temDadosFiscais && (
        <p className={estilos.aviso}>
          Não foi possível ler o CNPJ e a UF desta chave de acesso antiga. O total e os itens
          continuam válidos.
        </p>
      )}

      <section aria-label="Chave de acesso" className={estilos.chave}>
        <h4 className={estilos.tituloDaChave}>Chave de acesso</h4>
        <div className={estilos.caixaDaChave}>
          <code className={estilos.codigoDaChave}>{formatarChaveDeAcesso(nota.chaveDeAcesso)}</code>
          <button type="button" onClick={() => void copiarChave()} className={estilos.botaoCopiar}>
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copiar
          </button>
        </div>
        {urlDaSefaz && (
          <a
            href={urlDaSefaz}
            target="_blank"
            rel="noopener noreferrer"
            className={estilos.linkDaSefaz}
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Consultar na SEFAZ
          </a>
        )}
      </section>
    </div>
  );
}

export default AbaMetadadosNota;
