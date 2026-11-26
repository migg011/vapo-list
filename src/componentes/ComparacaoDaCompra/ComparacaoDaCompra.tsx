import { useMemo } from "react";
import type { CorrespondenciasDaCompra, ItemDoHistorico } from "@/tipos";
import type { AlteracaoDeCorrespondencia } from "@/servicos/analises/correspondenciasDaCompra";
import { compararPlanejadoComComprado, type LinhaDaComparacao } from "@/servicos/analises/compararPlanejadoComComprado";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import { chaveDoApelido } from "@/servicos/salas/chaveDoApelido";
import { formatarMoeda } from "@/utilitarios/formatacao/moeda";
import { formatarQuantidade } from "@/utilitarios/formatacao/quantidade";
import estilos from "./ComparacaoDaCompra.module.css";

interface PropsDaComparacaoDaCompra {
  planejados?: ItemDoHistorico[];
  comprados: ItemDoHistorico[];
  correspondencias?: CorrespondenciasDaCompra;
  apelidos?: MapaDeApelidos;
  ocupado?: boolean;
  aoAlterarCorrespondencia?: (alteracao: AlteracaoDeCorrespondencia) => Promise<void>;
  aoEsquecerApelido?: (chaveFiscal: string) => Promise<void>;
}

const GRUPOS: ReadonlyArray<{ situacao: LinhaDaComparacao["situacao"]; titulo: string }> = [
  { situacao: "encontrado", titulo: "Encontrados na lista" },
  { situacao: "confirmado", titulo: "Confirmados" },
  { situacao: "conferir", titulo: "A conferir" },
  { situacao: "semCorrespondencia", titulo: "Comprados sem correspondência" },
];

export function ComparacaoDaCompra({
  planejados, comprados, correspondencias, apelidos, ocupado = false, aoAlterarCorrespondencia, aoEsquecerApelido,
}: PropsDaComparacaoDaCompra) {
  const comparacao = useMemo(() => compararPlanejadoComComprado({
    planejados: planejados ?? [], comprados, correspondencias, apelidos,
  }), [planejados, comprados, correspondencias, apelidos]);

  const temApelidos = apelidos && Object.keys(apelidos).length > 0;
  const linhasAprendidas = Object.values(apelidos ?? {});

  return (
    <section className={estilos.painel} aria-label="Planejado × comprado">
      <h3>Planejado × comprado</h3>
      {planejados === undefined ? (
        <p>A lista anterior à leitura desta nota não está disponível para comparação.</p>
      ) : (
        <>
          <p>Comparação com a lista guardada ao processar esta nota. As sugestões exigem o mesmo tipo de produto. Confira marca, variante, medida e quantidade nas duas listas.</p>
          {planejados.length === 0 && <p>A lista estava vazia quando esta nota foi processada.</p>}
          <dl className={estilos.totais}>
            <div><dt>Encontrados</dt><dd>{formatarMoeda(comparacao.gastoEncontrado)}</dd></div>
            <div><dt>Confirmados</dt><dd>{formatarMoeda(comparacao.gastoConfirmado)}</dd></div>
            <div><dt>A conferir</dt><dd>{formatarMoeda(comparacao.gastoAConferir)}</dd></div>
            <div><dt>Sem correspondência</dt><dd>{formatarMoeda(comparacao.gastoSemCorrespondencia)}</dd></div>
          </dl>
          <p>Os valores somam as linhas dos produtos da nota. Diferenças no total da nota podem incluir descontos e outros ajustes.</p>
          {GRUPOS.map(({ situacao, titulo }) => {
            const linhas = comparacao.linhas.filter((linha) => linha.situacao === situacao);
            return linhas.length > 0 && (
              <details key={situacao} open={situacao === "conferir"}>
                <summary>{titulo} · {linhas.length}</summary>
                <ul aria-label={titulo}>
                  {linhas.map((linha, indice) => (
                    <li key={indice}>
                      <strong>{linha.comprado.name}</strong>
                      <span>Na nota · Qtd. {formatarQuantidade(linha.comprado.qty)} · {formatarMoeda(linha.gasto)}</span>
                      {linha.planejados.map((item) => (
                        <div className={estilos.candidato} key={item.id}>
                          <span>Na lista · {item.name} · Qtd. {formatarQuantidade(item.qty)}</span>
                          {situacao === "conferir" && aoAlterarCorrespondencia && (
                            <button type="button" disabled={ocupado} onClick={() => void aoAlterarCorrespondencia({
                              idDoComprado: linha.comprado.id,
                              idDoPlanejado: item.id,
                              idAnterior: correspondencias?.[linha.comprado.id] ?? null,
                            })}>Confirmar este item</button>
                          )}
                          {situacao === "confirmado" && !linha.aprendido && aoAlterarCorrespondencia && (
                            <button type="button" disabled={ocupado} onClick={() => void aoAlterarCorrespondencia({
                              idDoComprado: linha.comprado.id,
                              idDoPlanejado: null,
                              idAnterior: item.id,
                            })}>Desfazer</button>
                          )}
                          {situacao === "confirmado" && linha.aprendido && aoEsquecerApelido && (
                            <button
                              type="button"
                              disabled={ocupado}
                              className={estilos.botaoEsquecer}
                              onClick={() => {
                                const chaveFiscal = chaveDoApelido(linha.comprado.name);
                                if (chaveFiscal) void aoEsquecerApelido(chaveFiscal);
                              }}
                            >
                              Esquecer este aprendizado
                            </button>
                          )}
                        </div>
                      ))}
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
          {comparacao.semCompraIdentificada.length > 0 && (
            <details>
              <summary>Na lista, sem compra confirmada · {comparacao.semCompraIdentificada.length}</summary>
              <ul aria-label="Na lista, sem compra confirmada">
                {comparacao.semCompraIdentificada.map((item, indice) => (
                  <li key={indice}>{item.name} · Qtd. {formatarQuantidade(item.qty)}</li>
                ))}
              </ul>
            </details>
          )}
          {temApelidos && (
            <details>
              <summary>O que esta casa aprendeu · {linhasAprendidas.length}</summary>
              <ul aria-label="O que esta casa aprendeu" className={estilos.listaAprendidos}>
                {linhasAprendidas.map((apelido) => (
                  <li key={apelido.chaveFiscal} className={estilos.itemAprendido}>
                    <span className={estilos.parAprendido}>
                      <code>{apelido.rotuloFiscal}</code> → <strong>{apelido.nomePlanejado}</strong>
                    </span>
                    {aoEsquecerApelido && (
                      <button
                        type="button"
                        disabled={ocupado}
                        className={estilos.botaoEsquecer}
                        onClick={() => void aoEsquecerApelido(apelido.chaveFiscal)}
                      >
                        Esquecer
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
