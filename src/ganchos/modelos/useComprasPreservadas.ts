import { useEffect, useMemo, useRef, useState } from "react";
import { useAvisoSuperior } from "@/contextos/ContextoDeAvisoSuperior";
import { ErroDeAplicacao, ErroDeValidacao } from "@/servicos/erros/erros";
import { atualizarCorrespondenciasDaCompra, type PedidoDeCorrespondencia } from "@/servicos/analises/correspondenciasDaCompra";
import { buscarHtmlDaNfce } from "@/servicos/nfce/consultaDaNfce";
import {
  chaveDasComprasPreservadas, copiarLista, guardarCopiaDaLista, guardarNotaPendente,
  lerComprasPreservadas, prepararNotaPendente, removerNotaPendente, type NotaPendente,
} from "@/servicos/nfce/comprasPreservadas";
import type { DadosDaNfce } from "@/servicos/nfce/tipos";
import { restaurarCopiaDaLista, salvarNotaNoHistorico, salvarCorrespondenciaNoHistorico } from "@/servicos/persistencia/comprasPreservadas";
import { formatarMes } from "@/utilitarios/formatacao/mes";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { Categoria, Item, RegistroDoHistorico } from "@/tipos";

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
  const compras = useMemo(() => {
    void revisao;
    return lerComprasPreservadas(chave);
  }, [chave, revisao]);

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
    if (chave && !trava.current) definirLeitura({ chave, dados });
  }

  function cancelarLeitura(): void {
    if (!trava.current) definirLeitura(null);
  }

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
    if (processada) definirLeitura((atual) => atual === leitura ? null : atual);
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

  async function alterarCorrespondencia(pedido: PedidoDeCorrespondencia): Promise<void> {
    if (!chave || !idDaSala) return;
    await executar(async () => {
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
    compras, ocupado, leitura: leitura?.chave === chave ? leitura.dados : null,
    receberLeitura, cancelarLeitura, processarLeitura, registrarNota, reutilizarCopia, alterarCorrespondencia,
  };
}
