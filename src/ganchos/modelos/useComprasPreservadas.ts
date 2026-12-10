import { useEffect, useMemo, useRef, useState } from "react";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { ErroDeAplicacao, ErroDeValidacao } from "@/servicos/erros/erros";
import { atualizarCorrespondenciasDaCompra, type PedidoDeCorrespondencia } from "@/servicos/analises/correspondenciasDaCompra";
import { buscarHtmlDaNfce } from "@/servicos/nfce/consultaDaNfce";
import {
  chaveDasComprasPreservadas, copiarLista, guardarCopiaDaLista, guardarNotaPendente,
  lerComprasPreservadas, prepararNotaPendente, removerNotaPendente, type NotaPendente,
} from "@/servicos/nfce/comprasPreservadas";
import { gerarPrefixoDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import {
  guardarLeituraPendente, lerLeituraPendente, limparLeituraPendente, sincronizarQrNaSala,
} from "@/servicos/nfce/historicoDeQr";
import type { DadosDaNfce } from "@/servicos/nfce/tipos";
import { restaurarCopiaDaLista, salvarNotaNoHistorico, salvarCorrespondenciaNoHistorico } from "@/servicos/persistencia/comprasPreservadas";
import {
  carregarApelidos,
  esquecerApelidoDeProduto,
  registrarApelidoDeProduto,
  type MapaDeApelidos,
} from "@/servicos/salas/apelidosDeProduto";
import { formatarMes } from "@/utilitarios/formatacao/mes";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { Categoria, Item, ItemDoHistorico, RegistroDoHistorico } from "@/tipos";

// Identidade estável para o caso comum (sala sem apelido): o comparador
// memoizado não recalcula a conferência a cada render por causa de um `{}` novo.
const APELIDOS_VAZIOS: MapaDeApelidos = {};

interface ContextoDasCompras {
  idDaSala: string | null;
  idDoDono: string | null;
  itens: Item[];
  categorias: Categoria[];
  historico: RegistroDoHistorico[];
  estaCarregando: boolean;
}

interface LeituraPendente {
  chave: string;
  dados: DadosDaNfce;
}

export function useComprasPreservadas({
  idDaSala, idDoDono, itens, categorias, historico, estaCarregando,
}: ContextoDasCompras) {
  const { showToast } = useAvisoSuperior();
  const chave = idDaSala && idDoDono ? chaveDasComprasPreservadas(idDaSala, idDoDono) : null;
  const chaveAtual = useRef(chave);
  chaveAtual.current = chave;
  const [leitura, definirLeitura] = useState<LeituraPendente | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const trava = useRef(false);
  const [revisao, definirRevisao] = useState(0);
  // Guardar junto o id da sala impede que o aprendizado de uma sala apareça,
  // ainda que por um render, na conferência de outra.
  const [apelidosDaSala, definirApelidosDaSala] = useState<{
    idDaSala: string;
    mapa: MapaDeApelidos;
  } | null>(null);
  const apelidos = apelidosDaSala && apelidosDaSala.idDaSala === idDaSala ? apelidosDaSala.mapa : APELIDOS_VAZIOS;
  const compras = useMemo(() => {
    void revisao;
    return lerComprasPreservadas(chave);
  }, [chave, revisao]);

  useEffect(() => {
    if (!idDaSala) {
      definirApelidosDaSala(null);
      return;
    }
    let ativo = true;
    function registrarFalha(erro: unknown): void {
      if (!ativo) return;
      registrarDegradacao({
        modulo: "ApelidosDeProduto",
        mensagem: "Não foi possível acompanhar os produtos aprendidos desta lista.",
        causa: erro,
        chave: "carregar-apelidos",
      });
    }
    try {
      const cancelar = carregarApelidos({
        idDaSala,
        aoAtualizar: (carregados) => {
          if (ativo) definirApelidosDaSala({ idDaSala, mapa: carregados });
        },
        aoFalhar: registrarFalha,
      });
      return () => {
        ativo = false;
        cancelar();
      };
    } catch (erro) {
      registrarFalha(erro);
      return () => { ativo = false; };
    }
  }, [idDaSala]);

  useEffect(() => {
    const atualizar = (evento: StorageEvent): void => {
      if (evento.key === null || (chave && evento.key.startsWith(chave))) definirRevisao((anterior) => anterior + 1);
    };
    window.addEventListener("storage", atualizar);
    return () => window.removeEventListener("storage", atualizar);
  }, [chave]);

  async function executar(acao: () => Promise<void>, mensagem: string): Promise<boolean> {
    if (trava.current || !chave || estaCarregando) return false;
    trava.current = true;
    definirOcupado(true);
    try {
      await acao();
      return true;
    } catch (erro) {
      registrarDegradacao({ modulo: "ComprasPreservadas", mensagem, causa: erro });
      if (chaveAtual.current === chave) {
        showToast(erro instanceof ErroDeAplicacao ? erro.message : mensagem, "erro");
      }
      return false;
    } finally {
      definirRevisao((anterior) => anterior + 1);
      trava.current = false;
      definirOcupado(false);
    }
  }

  function receberLeitura(dados: DadosDaNfce): void {
    if (chave && !trava.current) {
      // Salva ANTES da consulta: se a SEFAZ falhar ou a página fechar, a
      // leitura volta sozinha na próxima abertura (retomada de QR).
      guardarLeituraPendente(chave, dados);
      definirLeitura({ chave, dados });
      // Espelho na sala (Sprint 12): outro dispositivo da casa vê o QR no
      // histórico. Nunca bloqueia nem lança — falha vira só degradação.
      if (idDaSala) void sincronizarQrNaSala({ idDaSala, dados, origem: "camera" });
    }
  }

  function cancelarLeitura(): void {
    if (!trava.current) {
      if (chave) limparLeituraPendente(chave);
      definirLeitura(null);
    }
  }

  // Retomada: QR lido numa sessão anterior (ou cuja consulta falhou) reabre o
  // diálogo de processamento — a menos que a nota já tenha virado pendente ou
  // já esteja no histórico, caso em que não há o que retomar. A ref grava a
  // chave já avaliada para a chegada tardia do histórico não repetir o ciclo.
  const retomadaAvaliadaRef = useRef<string | null>(null);
  useEffect(() => {
    if (!chave || retomadaAvaliadaRef.current === chave) return;
    const pendente = lerLeituraPendente(chave);
    if (!pendente) {
      retomadaAvaliadaRef.current = chave;
      return;
    }
    const jaPendente = lerComprasPreservadas(chave).notas
      .some((nota) => nota.chaveDeAcesso === pendente.accessKey);
    const jaNoHistorico = historico.some((mes) => mes.notasFiscais?.some((nota) => nota.chaveDeAcesso === pendente.accessKey));
    retomadaAvaliadaRef.current = chave;
    if (jaPendente || jaNoHistorico) {
      limparLeituraPendente(chave);
      return;
    }
    if (!trava.current) definirLeitura({ chave, dados: pendente });
  }, [chave, historico]);

  async function processarLeitura(guardarCopia: boolean): Promise<boolean> {
    if (!chave || leitura?.chave !== chave) return false;
    const copia = copiarLista(itens);
    const processada = await executar(async () => {
      const { dados } = leitura;
      if (guardarCopia && copia.itens.length) guardarCopiaDaLista(chave, copia);
      const registro = historico.find((mes) => mes.notasFiscais?.some((nota) => nota.chaveDeAcesso === dados.accessKey));
      const aguardando = lerComprasPreservadas(chave).notas.find((nota) => nota.chaveDeAcesso === dados.accessKey);
      const resultado = !registro && !aguardando ? await buscarHtmlDaNfce(dados) : null;
      if (resultado && resultado.kind !== "success") {
        throw new ErroDeAplicacao(resultado.error ?? "A SEFAZ está indisponível no momento.");
      }
      if (resultado) guardarNotaPendente(chave, prepararNotaPendente(resultado, copia));
      if (chaveAtual.current !== chave) return;
      showToast(registro ? `Nota já registrada em ${formatarMes(registro.id)}.`
        : aguardando ? "A nota já aguarda a escolha do mês."
          : guardarCopia && copia.itens.length ? "Nota encaminhada e cópia da lista salva." : "Nota encaminhada para Finalizar mês.");
    }, "Não foi possível processar a nota fiscal.");
    if (processada) {
      limparLeituraPendente(chave);
      definirLeitura((atual) => atual === leitura ? null : atual);
    }
    return processada && chaveAtual.current === chave;
  }

  async function registrarNota(nota: NotaPendente, chaveDoMes: string): Promise<void> {
    if (!chave || !idDaSala) return;
    await executar(async () => {
      const atual = lerComprasPreservadas(chave).notas.find((pendente) => pendente.chaveDeAcesso === nota.chaveDeAcesso) ?? nota;
      const resultado = await salvarNotaNoHistorico({ idDaSala, chaveDoMes, nota: atual, categorias, historico });
      removerNotaPendente(chave, nota);
      if (chaveAtual.current !== chave) return;
      showToast(resultado.tipo === "duplicada"
        ? `Nota já registrada em ${formatarMes(resultado.mes)}.`
        : `Nota registrada em ${formatarMes(chaveDoMes)}.`, resultado.tipo === "duplicada" ? "informacao" : "sucesso");
    }, "Não foi possível salvar a nota no mês escolhido.");
  }

  function itensDaNota(pedido: PedidoDeCorrespondencia): {
    comprados: ItemDoHistorico[];
    planejados: ItemDoHistorico[];
  } {
    if (pedido.mes) {
      const registro = historico.find((mes) => mes.id === pedido.mes);
      const nota = registro?.notasFiscais?.find((fiscal) => fiscal.chaveDeAcesso === pedido.chaveDeAcesso);
      const prefixo = gerarPrefixoDeItemDaNfce(pedido.chaveDeAcesso);
      return {
        comprados: registro ? registro.items.filter((item) => item.id.startsWith(prefixo)) : [],
        planejados: nota?.listaUtilizada ?? [],
      };
    }
    const nota = chave
      ? lerComprasPreservadas(chave).notas.find((pendente) => pendente.chaveDeAcesso === pedido.chaveDeAcesso)
      : undefined;
    return { comprados: nota?.itens ?? [], planejados: nota?.listaUtilizada ?? [] };
  }

  async function aprenderProduto(
    pedido: PedidoDeCorrespondencia,
    origem: { comprados: ItemDoHistorico[]; planejados: ItemDoHistorico[] },
  ): Promise<void> {
    if (!idDaSala || !pedido.idDoPlanejado) return;
    const comprado = origem.comprados.find((item) => item.id === pedido.idDoComprado);
    const planejado = origem.planejados.find((item) => item.id === pedido.idDoPlanejado);
    if (!comprado || !planejado) return;
    try {
      const apelido = await registrarApelidoDeProduto({
        idDaSala,
        nomeFiscal: comprado.name,
        nomePlanejado: planejado.name,
      });
      if (chaveAtual.current === chave) {
        definirApelidosDaSala((anterior) => ({
          idDaSala,
          mapa: {
            ...(anterior?.idDaSala === idDaSala ? anterior.mapa : {}),
            [apelido.chaveFiscal]: apelido,
          },
        }));
      }
    } catch (erro) {
      registrarDegradacao({
        modulo: "ApelidosDeProduto",
        mensagem: "A correspondência foi salva, mas o produto não pôde ser aprendido para as próximas notas.",
        causa: erro,
        chave: "gravar-apelido",
      });
    }
  }

  async function esquecerApelido(chaveFiscal: string): Promise<void> {
    if (!idDaSala || !chave || trava.current || estaCarregando) return;
    trava.current = true;
    definirOcupado(true);
    try {
      await esquecerApelidoDeProduto({ idDaSala, chaveFiscal });
      if (chaveAtual.current !== chave) return;
      definirApelidosDaSala((anterior) => {
        if (!anterior || anterior.idDaSala !== idDaSala) return anterior;
        return {
          idDaSala,
          mapa: Object.fromEntries(
            Object.entries(anterior.mapa).filter(([chave]) => chave !== chaveFiscal),
          ),
        };
      });
      showToast("Aprendizado esquecido. A próxima compra volta a perguntar.", "informacao");
    } catch (erro) {
      registrarDegradacao({
        modulo: "ApelidosDeProduto",
        mensagem: "Não foi possível esquecer este aprendizado.",
        causa: erro,
        chave: "esquecer-apelido",
      });
      if (chaveAtual.current === chave) showToast("Não foi possível esquecer este aprendizado.", "erro");
    } finally {
      trava.current = false;
      definirOcupado(false);
    }
  }

  async function alterarCorrespondencia(pedido: PedidoDeCorrespondencia): Promise<void> {
    if (!chave || !idDaSala) return;
    const origemDoAprendizado = itensDaNota(pedido);
    const confirmada = await executar(async () => {
      if (pedido.mes) {
        await salvarCorrespondenciaNoHistorico({ ...pedido, idDaSala });
      } else {
        const nota = lerComprasPreservadas(chave).notas.find((pendente) => pendente.chaveDeAcesso === pedido.chaveDeAcesso);
        if (!nota) throw new ErroDeValidacao("Esta nota não está mais pendente. Confira o histórico do mês.");
        const correspondencias = atualizarCorrespondenciasDaCompra({
          planejados: nota.listaUtilizada ?? [], comprados: nota.itens, correspondencias: nota.correspondencias,
        }, pedido);
        guardarNotaPendente(chave, { ...nota, correspondencias });
      }
      if (chaveAtual.current === chave) showToast(pedido.idDoPlanejado ? "Correspondência confirmada." : "Correspondência desfeita.");
    }, "Não foi possível alterar a correspondência.");
    if (confirmada) await aprenderProduto(pedido, origemDoAprendizado);
  }

  async function reutilizarCopia(): Promise<void> {
    if (!chave || !idDaSala || !compras.copia) return;
    const copia = compras.copia;
    await executar(async () => {
      const quantidade = await restaurarCopiaDaLista({ idDaSala, copia, atuais: itens });
      if (chaveAtual.current === chave) {
        showToast(quantidade ? "Itens da cópia adicionados à lista atual." : "A lista atual já contém os itens da cópia.");
      }
    }, "Não foi possível reutilizar a cópia da lista.");
  }

  return {
    compras, apelidos, ocupado, leitura: leitura?.chave === chave ? leitura.dados : null,
    receberLeitura, cancelarLeitura, processarLeitura, registrarNota, reutilizarCopia, alterarCorrespondencia, esquecerApelido,
  };
}
