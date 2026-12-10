import { useState } from "react";
import DialogoDeMes from "@/componentes/DialogoDeMes/DialogoDeMes";
import type { ComprasPreservadas, NotaPendente } from "@/servicos/nfce/comprasPreservadas";
import type { RegistroDoHistorico } from "@/tipos";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import estilos from "./PainelDeNotasFiscais.module.css";
import { ComparacaoDaCompra } from "@/componentes/ComparacaoDaCompra/ComparacaoDaCompra";
import type { PedidoDeCorrespondencia } from "@/servicos/analises/correspondenciasDaCompra";
import { chaveDoMesDeEmissaoPelaChaveDeAcesso } from "@/servicos/nfce/chaveDeAcesso";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";

interface PropsDoPainelDeNotasFiscais {
  compras: ComprasPreservadas;
  historico: RegistroDoHistorico[];
  apelidos?: MapaDeApelidos;
  ocupado: boolean;
  aoRegistrarNota: (nota: NotaPendente, mes: string) => Promise<void>;
  aoReutilizarCopia: () => Promise<void>;
  aoAlterarCorrespondencia: (pedido: PedidoDeCorrespondencia) => Promise<void>;
  aoEsquecerApelido?: (chaveFiscal: string) => Promise<void>;
  /** Reabre o scanner para ler a próxima nota sem sair desta tela (Sprint 12). */
  aoLerOutraNota?: () => void;
}

export function PainelDeNotasFiscais({
  compras, historico, apelidos, ocupado, aoRegistrarNota, aoReutilizarCopia, aoAlterarCorrespondencia, aoEsquecerApelido, aoLerOutraNota,
}: PropsDoPainelDeNotasFiscais) {
  const [chaveSelecionada, selecionarChave] = useState<string | null>(null);
  const notaSelecionada = compras.notas.find((nota) => nota.chaveDeAcesso === chaveSelecionada);

  if (!compras.copia && !compras.notas.length) return null;

  return (
    <section className={estilos.painel} aria-label="Notas fiscais e lista salva">
      {compras.notas.length > 0 && (
        <div className={estilos.bloco}>
          <h2>Notas fiscais pendentes</h2>
          <p>Escolha o mês de cada nota para registrá-la no histórico.</p>
          {aoLerOutraNota && (
            <button type="button" disabled={ocupado} onClick={aoLerOutraNota}>
              Ler outra nota
            </button>
          )}
          <ul className={estilos.notas}>
            {compras.notas.map((nota) => (
              <li key={nota.chaveDeAcesso}>
                <div className={estilos.linha}>
                <div>
                  <strong>NFC-e final {nota.chaveDeAcesso.slice(-6)}</strong>
                  <p>{nota.itens.length} {nota.itens.length === 1 ? "item" : "itens"}
                    {nota.total !== undefined && ` · ${formatarMoeda(nota.total)}`}
                  </p>
                </div>
                <button type="button" disabled={ocupado} onClick={() => selecionarChave(nota.chaveDeAcesso)}>
                  Escolher mês
                </button>
                </div>
                <ComparacaoDaCompra
                  planejados={nota.listaUtilizada}
                  comprados={nota.itens}
                  correspondencias={nota.correspondencias}
                  apelidos={apelidos}
                  ocupado={ocupado}
                  aoAlterarCorrespondencia={(alteracao) => aoAlterarCorrespondencia({
                    ...alteracao, chaveDeAcesso: nota.chaveDeAcesso,
                  })}
                  aoEsquecerApelido={aoEsquecerApelido}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      {compras.copia && (
        <div className={estilos.bloco}>
          <h2>Lista salva para reutilizar</h2>
          <p>{compras.copia.itens.length} {compras.copia.itens.length === 1 ? "item salvo" : "itens salvos"} neste navegador.</p>
          <p>Os itens que faltam serão adicionados como pendentes à lista atual.</p>
          <button type="button" disabled={ocupado} onClick={() => void aoReutilizarCopia()}>
            Reutilizar lista salva
          </button>
        </div>
      )}
      <DialogoDeMes
        finalidade="notaFiscal"
        history={historico}
        mesSugerido={notaSelecionada
          ? (notaSelecionada.dataDeEmissao && /^\d{4}-\d{2}/.test(notaSelecionada.dataDeEmissao)
            ? notaSelecionada.dataDeEmissao.slice(0, 7)
            : chaveDoMesDeEmissaoPelaChaveDeAcesso(notaSelecionada.chaveDeAcesso))
          : null}
        open={Boolean(notaSelecionada)}
        onSelect={(mes) => {
          selecionarChave(null);
          if (notaSelecionada) void aoRegistrarNota(notaSelecionada, mes);
        }}
        onCancel={() => selecionarChave(null)}
      />
    </section>
  );
}
