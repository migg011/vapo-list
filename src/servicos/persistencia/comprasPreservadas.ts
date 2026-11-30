import { db } from "@/biblioteca/firebase";
import { normalizarOrdenadoParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import { STATUS_DO_ITEM } from "@/constantes/categorias";
import { ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";
import type { CopiaDaLista, NotaPendente } from "@/servicos/nfce/comprasPreservadas";
import { ehChaveDeAcessoValida } from "@/servicos/nfce/chaveDeAcesso";
import { montarHistoricoComNota } from "@/servicos/nfce/historicoDaNota";
import { gerarPrefixoDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import { atualizarCorrespondenciasDaCompra, type PedidoDeCorrespondencia } from "@/servicos/analises/correspondenciasDaCompra";
import type { Categoria, Item, ItemDoHistorico, RegistroDoHistorico } from "@/tipos";
import { ehMesFuturo, obterMesesParaFechamento } from "@/utilitarios/formatacao/mes";
import { segmentosDoHistorico, segmentosDoItem } from "./caminhos";
import { doc, runTransaction, type Firestore } from "./firestore";
import { dadosDoDocumento } from "./leitura";
import { LIMITE_DE_OPERACOES_POR_LOTE } from "./limites";
import { payloadParaODocumento } from "./traducao";

function obterBanco(): Firestore {
  if (!db || !navigator.onLine) {
    throw new ErroDePersistencia("Conecte-se à internet para concluir esta operação.");
  }
  return db;
}

export async function salvarCorrespondenciaNoHistorico(
  pedido: PedidoDeCorrespondencia & { idDaSala: string },
): Promise<void> {
  if (!pedido.mes || !/^\d{4}-(0[1-9]|1[0-2])$/.test(pedido.mes) || !ehChaveDeAcessoValida(pedido.chaveDeAcesso)) {
    throw new ErroDeValidacao("O mês ou a nota da correspondência é inválido.");
  }
  const banco = obterBanco();
  const referencia = doc(banco, ...segmentosDoHistorico(pedido.idDaSala, pedido.mes));
  await runTransaction(banco, async (transacao) => {
    const documento = await transacao.get(referencia);
    if (!documento.exists()) throw new ErroDeValidacao("Este mês não está mais disponível.");
    const registro = dadosDoDocumento<RegistroDoHistorico>(documento);
    const nota = registro.notasFiscais?.find((salva) => salva.chaveDeAcesso === pedido.chaveDeAcesso);
    if (!nota) throw new ErroDeValidacao("Esta nota não pertence ao mês escolhido.");
    const prefixo = gerarPrefixoDeItemDaNfce(pedido.chaveDeAcesso);
    const correspondencias = atualizarCorrespondenciasDaCompra({
      planejados: nota.listaUtilizada ?? [],
      comprados: registro.items.filter((item) => item.id.startsWith(prefixo)),
      correspondencias: nota.correspondencias,
    }, pedido);
    const notasFiscais = registro.notasFiscais?.map((salva) => salva === nota ? { ...salva, correspondencias } : salva);
    transacao.update(referencia, payloadParaODocumento(referencia.path, { notasFiscais }));
  });
}

interface DestinoDaNota {
  idDaSala: string;
  chaveDoMes: string;
  nota: NotaPendente;
  categorias: Categoria[];
  historico: RegistroDoHistorico[];
}

export async function salvarNotaNoHistorico({
  idDaSala, chaveDoMes, nota, categorias, historico,
}: DestinoDaNota): Promise<{ tipo: "salva" } | { tipo: "duplicada"; mes: string }> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(chaveDoMes) || ehMesFuturo(chaveDoMes)) {
    throw new ErroDeValidacao("Selecione o mês atual ou um mês anterior.");
  }
  if (!ehChaveDeAcessoValida(nota.chaveDeAcesso) || nota.itens.length === 0) {
    throw new ErroDeValidacao("Esta nota não tem dados válidos para registrar.");
  }
  const banco = obterBanco();
  const mesesComMesmaNota = historico
    .filter((registro) => registro.notasFiscais?.some((salva) => salva.chaveDeAcesso === nota.chaveDeAcesso))
    .map((registro) => registro.id);
  // Lê as opções do seletor na mesma transação para dois dispositivos não salvarem a nota em meses diferentes.
  const meses = new Set([chaveDoMes, ...obterMesesParaFechamento(), ...mesesComMesmaNota]);
  const referencias = [...meses].map((mes) => doc(banco, ...segmentosDoHistorico(idDaSala, mes)));

  return runTransaction(banco, async (transacao) => {
    const documentos = await Promise.all(referencias.map((referencia) => transacao.get(referencia)));
    let anterior: RegistroDoHistorico | undefined;
    for (const documento of documentos) {
      if (!documento.exists()) continue;
      const registro = dadosDoDocumento<RegistroDoHistorico>(documento);
      if (registro.notasFiscais?.some((salva) => salva.chaveDeAcesso === nota.chaveDeAcesso)) {
        return { tipo: "duplicada", mes: documento.id };
      }
      if (documento.id === chaveDoMes) anterior = registro;
    }
    const destino = doc(banco, ...segmentosDoHistorico(idDaSala, chaveDoMes));
    const registro = montarHistoricoComNota({ chaveDoMes, nota, categorias, anterior });
    transacao.set(destino, payloadParaODocumento(destino.path, { ...registro }));
    return { tipo: "salva" };
  });
}

interface DadosDaRestauracao {
  idDaSala: string;
  copia: CopiaDaLista;
  atuais: Item[];
}

export async function restaurarCopiaDaLista({ idDaSala, copia, atuais }: DadosDaRestauracao): Promise<number> {
  const nomesAtuais = new Set(atuais.map((item) => normalizarOrdenadoParaDeduplicar(item.name)));
  const faltantes = copia.itens.filter((item) => !nomesAtuais.has(normalizarOrdenadoParaDeduplicar(item.name)));
  if (!faltantes.length) return 0;

  const banco = obterBanco();
  let restaurados = 0;
  for (let inicio = 0; inicio < faltantes.length; inicio += LIMITE_DE_OPERACOES_POR_LOTE) {
    restaurados += await restaurarParteDaCopia(
      banco, idDaSala, faltantes.slice(inicio, inicio + LIMITE_DE_OPERACOES_POR_LOTE),
    );
  }
  return restaurados;
}

function restaurarParteDaCopia(banco: Firestore, idDaSala: string, itens: ItemDoHistorico[]): Promise<number> {
  const referencias = itens.map((item) => {
    const id = item.id.startsWith("copia-") ? item.id : `copia-${item.id}`;
    return doc(banco, ...segmentosDoItem(idDaSala, id));
  });
  return runTransaction(banco, async (transacao) => {
    const documentos = await Promise.all(referencias.map((referencia) => transacao.get(referencia)));
    let restaurados = 0;
    documentos.forEach((documento, indice) => {
      if (documento.exists()) return;
      const referencia = referencias[indice];
      const dados = { ...itens[indice], id: referencia.id, status: STATUS_DO_ITEM.PENDENTE, createdAt: Date.now() };
      transacao.set(referencia, payloadParaODocumento(referencia.path, dados));
      restaurados++;
    });
    return restaurados;
  });
}
