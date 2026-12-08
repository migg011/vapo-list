

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAutenticacao } from "@/biblioteca/useAutenticacao";
import { useNomeDeExibicao } from "./useNomeDeExibicao";
import { usePosseDaSala } from "./usePosseDaSala";
import { useGestaoDaSala } from "./useGestaoDaSala";
import { useIndiceDeSalas } from "./useIndiceDeSalas";
import { useSincronizacaoFirebase, type MotivoDeFimDeSessao } from "./useSincronizacaoFirebase";
import { useOperacoesDoItem } from "../itens/useOperacoesDoItem";
import { useGestaoDeCategorias } from "../itens/useGestaoDeCategorias";
import { useGestaoDoHistorico } from "../modelos/useGestaoDoHistorico";
import { useEstatisticasDaLista } from "../calculados/useEstatisticasDaLista";
import { useEstaOnline } from "../ui/useEstaOnline";
import { useAvisosDeConexao } from "../ui/useAvisosDeConexao";
import { CATEGORIAS_PADRAO } from "@/constantes/categorias";
import {
  aplicarRedirecionamentosDeCategoria,
  consolidarCategorias,
} from "@/servicos/categorizacao/consolidacaoDeCategorias";
import { iniciarAgendadorDeReproducao, pararAgendadorDeReproducao } from "@/servicos/foraLinha/reproducao";
import { removerProprioVinculo } from "@/servicos/persistencia/participantesDaSala";
import { ErroDeValidacao } from "@/servicos/erros/erros";
import {
  areCategoriesEqual,
  areHistoryRecordsEqual,
  areItemFieldsEqual,
} from "./comparacaoDeItens";
import type { Categoria, RegistroDoHistorico, Item } from "@/tipos";
import type { PreferenciasDoUsuario } from "@/servicos/categorizacao/tipos";

interface OpcoesDaListaDeCompras {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onSessionEnd?: (reason: MotivoDeFimDeSessao) => void;
}

export function useListaDeCompras(options?: OpcoesDaListaDeCompras) {
  const { onError, onSuccess, onSessionEnd } = options || {};
  const estaOnline = useEstaOnline();
  useAvisosDeConexao();
  const { uid, loading: authLoading } = useAutenticacao();
  const { nomeDeExibicao, definirNomeDeExibicao } = useNomeDeExibicao();

  const roomMgmt = useGestaoDaSala(uid, nomeDeExibicao, { onError, onSuccess });
  const indice = useIndiceDeSalas({
    usuarioId: uid ?? roomMgmt.currentUserId,
    idDaSalaAtiva: roomMgmt.idDaSala,
  });

  const idDaSalaDaSessao = roomMgmt.idDaSala;
  const esquecerDoIndice = indice.esquecer;
  const salaEmSaida = useRef<string | null>(null);
  const salaEmExclusao = useRef<string | null>(null);
  const idDaSalaAtual = useRef(idDaSalaDaSessao);
  idDaSalaAtual.current = idDaSalaDaSessao;

  /**
   * Fim de sessão (sala excluída pelo dono ou inexistente): a sala sai do
   * índice imediatamente — ela não pode reaparecer na tela de iniciação nem
   * no compartilhamento. A remoção também sobe para o perfil.
   */
  const encerrarSessao = useCallback(
    (motivo: MotivoDeFimDeSessao) => {
      if (idDaSalaDaSessao && (salaEmSaida.current === idDaSalaDaSessao || salaEmExclusao.current === idDaSalaDaSessao)) return;
      onSessionEnd?.(motivo);
      if (idDaSalaDaSessao) esquecerDoIndice(idDaSalaDaSessao);
    },
    [onSessionEnd, idDaSalaDaSessao, esquecerDoIndice],
  );

  const firebaseSync = useSincronizacaoFirebase(
    roomMgmt.idDaSala,
    encerrarSessao,
  );

  const ownership = usePosseDaSala(
    roomMgmt.idDaSala,
    roomMgmt.currentUserId,
    firebaseSync.idDoDonoDaSala,
  );

  const [localCustomCategories, setLocalCustomCategories] = useState<
    Record<string, string>
  >({});
  const [localPreferences, setLocalPreferences] =
    useState<PreferenciasDoUsuario | null>(null);
  const syncedFromFirestore = useRef(false);

  // Isolamento de sala: ao trocar de sala, o estado local (preferências de
  // categorização e categorias customizadas) é ZERADO e re-sincronizado a
  // partir da sala nova — nada vaza entre sessões dentro da mesma SPA.
  const previousRoomRef = useRef<string | null>(null);
  useEffect(() => {
    const roomId = roomMgmt.idDaSala;
    if (previousRoomRef.current !== roomId) {
      previousRoomRef.current = roomId;
      syncedFromFirestore.current = false;
      setLocalCustomCategories({});
      setLocalPreferences(null);
    }
  }, [roomMgmt.idDaSala]);

  // Copia as categorias customizadas e as preferencias do Firestore para o estado local na carga inicial
  useEffect(() => {
    if (firebaseSync.estaPronto && !syncedFromFirestore.current) {
      if (
        firebaseSync.categoriasCustomizadas &&
        Object.keys(firebaseSync.categoriasCustomizadas).length > 0
      ) {
        setLocalCustomCategories(firebaseSync.categoriasCustomizadas);
      }
      if (
        firebaseSync.preferenciasDeCategorizacao &&
        Object.keys(firebaseSync.preferenciasDeCategorizacao).length > 0
      ) {
        setLocalPreferences(firebaseSync.preferenciasDeCategorizacao);
      }
      syncedFromFirestore.current = true;
    }
  }, [
    firebaseSync.estaPronto,
    firebaseSync.categoriasCustomizadas,
    firebaseSync.preferenciasDeCategorizacao,
  ]);

  const preferenciasDeCategorizacao =
    firebaseSync.preferenciasDeCategorizacao ?? localPreferences ?? null;

  const { categorias: categories, redirecionamentos } = useMemo(
    () => consolidarCategorias(CATEGORIAS_PADRAO, firebaseSync.categorias),
    [firebaseSync.categorias],
  );

  const itensConsolidados = useMemo(
    () => aplicarRedirecionamentosDeCategoria(firebaseSync.itens, redirecionamentos),
    [firebaseSync.itens, redirecionamentos],
  );

  const ready = Boolean(roomMgmt.idDaSala) && firebaseSync.estaPronto;

  useEffect(() => {
    iniciarAgendadorDeReproducao();
    return () => { pararAgendadorDeReproducao(); };
  }, []);

  const stableItems = useStableItems(itensConsolidados);
  const stableCategories = useStableCategories(categories);
  const stableHistory = useStableHistory(firebaseSync.historico);

  const itemOps = useOperacoesDoItem({
    items: stableItems,
    categoriasCustomizadas: localCustomCategories,
    preferenciasDeCategorizacao,
    idDaSala: roomMgmt.idDaSala,
    ready,
    onError,
    onSuccess,
  });

  const categoryMgmt = useGestaoDeCategorias({
    items: stableItems,
    categories: stableCategories,
    categoriasCustomizadas: localCustomCategories,
    preferenciasDeCategorizacao,
    idDaSala: roomMgmt.idDaSala,
    ready,
    onSetCustomCategories: setLocalCustomCategories,
    onSetPreferences: setLocalPreferences,
    onError,
    onSuccess,
  });

  const historyMgmt = useGestaoDoHistorico({
    items: stableItems,
    categories: stableCategories,
    history: stableHistory,
    idDaSala: roomMgmt.idDaSala,
    ready,
    onError,
    onSuccess,
  });

  const stats = useEstatisticasDaLista(itemOps.optimisticItems, stableCategories);

  const estaCarregando = firebaseSync.estaCarregando || roomMgmt.estaInicializando;

  const gerarLinkDeConvite = useCallback((listId: string): string => {
    const baseUrl = window.location.origin;
    return `${baseUrl}/join/${listId}`;
  }, []);

  const criarSalaNaSessao = roomMgmt.criarSala;
  const sairDaSessao = roomMgmt.sairDaSala;
  const registrarNoIndice = indice.registrar;
  const posseAnterior = useRef<{ sala: string; dono: string } | null>(null);
  const donoObservado = firebaseSync.idDoDonoDaSala;
  const idDaPessoaAtual = roomMgmt.currentUserId;

  useEffect(() => {
    if (!idDaSalaDaSessao || !donoObservado || estaCarregando) return;
    const anterior = posseAnterior.current;
    posseAnterior.current = { sala: idDaSalaDaSessao, dono: donoObservado };
    if (anterior?.sala === idDaSalaDaSessao && anterior.dono !== donoObservado) {
      registrarNoIndice({ idDaSala: idDaSalaDaSessao, papel: donoObservado === idDaPessoaAtual ? "dono" : "participante" });
    }
  }, [donoObservado, estaCarregando, idDaPessoaAtual, idDaSalaDaSessao, registrarNoIndice]);

  const apagarSalaComConfirmacao = ownership.apagarSala;
  const apagarSala = useCallback(async (): Promise<boolean> => {
    if (!idDaSalaDaSessao || salaEmExclusao.current) return false;
    salaEmExclusao.current = idDaSalaDaSessao;
    try {
      return await apagarSalaComConfirmacao();
    } finally {
      salaEmExclusao.current = null;
    }
  }, [idDaSalaDaSessao, apagarSalaComConfirmacao]);

  const criarSala = useCallback(
    async (rotulo?: string): Promise<string> => {
      const id = await criarSalaNaSessao();
      registrarNoIndice({ idDaSala: id, rotulo, papel: "dono" });
      return id;
    },
    [criarSalaNaSessao, registrarNoIndice],
  );

  // Sair da sala também a esquece do índice: ela deixa de aparecer no seletor.
  const sairDaSala = useCallback(() => {
    const salaAtiva = idDaSalaDaSessao;
    sairDaSessao();
    if (salaAtiva) esquecerDoIndice(salaAtiva);
  }, [idDaSalaDaSessao, sairDaSessao, esquecerDoIndice]);

  const idDaPessoa = roomMgmt.currentUserId;
  const desvincularDaSala = useCallback(async (): Promise<void> => {
    if (salaEmSaida.current) return;
    if (!idDaSalaDaSessao || !idDaPessoa || estaCarregando || ownership.ehDono) {
      throw new ErroDeValidacao("Aguarde a sala carregar ou volte ao menu para ver as opções do dono.");
    }
    salaEmSaida.current = idDaSalaDaSessao;
    try {
      await removerProprioVinculo(idDaSalaDaSessao, idDaPessoa);
      if (idDaSalaAtual.current === idDaSalaDaSessao) sairDaSala();
      else esquecerDoIndice(idDaSalaDaSessao);
    } finally {
      salaEmSaida.current = null;
    }
  }, [idDaSalaDaSessao, idDaPessoa, estaCarregando, ownership.ehDono, sairDaSala, esquecerDoIndice]);

  return useMemo(() => ({
    idDaSala: roomMgmt.idDaSala,
    estaInicializando: roomMgmt.estaInicializando || authLoading,
    idDoDono: roomMgmt.currentUserId,
    criarSala,
    entrarNaSala: roomMgmt.entrarNaSala,
    sairDaSala,
    fecharSala: sairDaSessao,
    erroDeSincronizacao: firebaseSync.erroDeSincronizacao,
    tentarNovamenteSincronizacao: firebaseSync.tentarNovamenteSincronizacao,
    desvincularDaSala,
    trocarDeSala: roomMgmt.definirSalaAtiva,
    salas: indice.salas,
    salasDoDono: indice.salasDoDono,
    renomearSala: indice.renomear,
    esquecerSala: indice.esquecer,
    gerarLinkDeConvite,

    nomeDeExibicao,
    definirNomeDeExibicao,
    ehDono: ownership.ehDono,
    estaApagando: ownership.estaApagando,
    nomeDoDonoDaSala: firebaseSync.nomeDoDonoDaSala,
    idDoDonoDaSala: firebaseSync.idDoDonoDaSala,
    apagarSala,

    itens: itemOps.optimisticItems,
    categorias: stableCategories,
    categoriasCustomizadas: localCustomCategories,
    preferenciasDeCategorizacao,
    estatisticas: stats.estatisticas,
    itensPorCategoria: stats.itensPorCategoria,
    relatoriosPorCategoria: stats.relatoriosPorCategoria,
    historico: stableHistory,
    obterResumoDoAno: historyMgmt.obterResumoDoAno,
    finalizarMesAtual: historyMgmt.finalizarMesAtual,
    estaFinalizando: historyMgmt.estaFinalizando,
    removerRegistroDoHistorico: historyMgmt.removerRegistroDoHistorico,
    limparHistorico: historyMgmt.limparHistorico,
    mesAlterado: historyMgmt.mesAlterado,
    idDestacado: itemOps.idDestacado,
    confirmarAlteracaoDoMes: historyMgmt.confirmarAlteracaoDoMes,

    adicionarItem: itemOps.adicionarItem,
    removerItem: itemOps.removerItem,
    atualizarQuantidade: itemOps.atualizarQuantidade,
    atualizarPreco: itemOps.atualizarPreco,
    atualizarNomeDoItem: itemOps.updateName,
    alternarComprado: itemOps.alternarComprado,
    alternarIgnorado: itemOps.alternarIgnorado,
    redefinirTudo: itemOps.redefinirTudo,
    limparTudo: itemOps.limparTudo,
    marcarTudoComoComprado: itemOps.marcarTudoComoComprado,
    alternarCompradoDaCategoria: itemOps.alternarCompradoDaCategoria,

    redefinirCategoriasCustomizadas: categoryMgmt.redefinirCategoriasCustomizadas,
    redefinirPreferencias: categoryMgmt.redefinirPreferencias,
    adicionarCategoria: categoryMgmt.adicionarCategoria,
    removerCategoria: categoryMgmt.removerCategoria,
    definirCategoriaDoItem: categoryMgmt.definirCategoriaDoItem,

    estaCarregando,
    estaOnline,
  }), [
    roomMgmt.idDaSala, roomMgmt.estaInicializando, roomMgmt.currentUserId, authLoading,
    roomMgmt.entrarNaSala, roomMgmt.definirSalaAtiva,
    criarSala, sairDaSala, sairDaSessao, desvincularDaSala,
    indice.salas, indice.salasDoDono, indice.renomear, indice.esquecer,
    gerarLinkDeConvite, nomeDeExibicao, definirNomeDeExibicao,
    ownership.ehDono, ownership.estaApagando, apagarSala,
    firebaseSync.nomeDoDonoDaSala, firebaseSync.idDoDonoDaSala,
    firebaseSync.erroDeSincronizacao, firebaseSync.tentarNovamenteSincronizacao,
    stableCategories, localCustomCategories, preferenciasDeCategorizacao,
    itemOps.optimisticItems,
    stats.estatisticas, stats.itensPorCategoria, stats.relatoriosPorCategoria,
    stableHistory,
    historyMgmt.obterResumoDoAno, historyMgmt.finalizarMesAtual, historyMgmt.estaFinalizando,
    historyMgmt.removerRegistroDoHistorico, historyMgmt.limparHistorico,
    historyMgmt.mesAlterado, historyMgmt.confirmarAlteracaoDoMes,
    itemOps.idDestacado,
    itemOps.adicionarItem, itemOps.removerItem, itemOps.atualizarQuantidade, itemOps.atualizarPreco, itemOps.updateName,
    itemOps.alternarComprado, itemOps.alternarIgnorado,
    itemOps.redefinirTudo, itemOps.limparTudo, itemOps.marcarTudoComoComprado,
    itemOps.alternarCompradoDaCategoria,
    categoryMgmt.redefinirCategoriasCustomizadas, categoryMgmt.redefinirPreferencias,
    categoryMgmt.adicionarCategoria, categoryMgmt.removerCategoria, categoryMgmt.definirCategoriaDoItem,
    estaCarregando, estaOnline,
  ]);
}

// Estabilizacao: evita re-renders em cascata quando o snapshot do Firestore
// devolve uma referencia de array nova, mas com o conteudo identico.

/**
 * Camada única e canônica de estabilização: delega a comparação de igualdade
 * aos comparadores de campo de snapshotItems.ts (fonte única da verdade).
 * A cadeia anterior de 4 comparadores manuais paralelos foi consolidada aqui —
 * qualquer campo novo é decidido UMA vez, na ingestão.
 */
function useStableArray<T extends { id: string }>(
  input: T[],
  areEqual: (a: T, b: T) => boolean,
): T[] {
  const ref = useRef<{ items: T[]; map: Map<string, T> } | null>(null);
  const prev = ref.current;
  if (prev && input === prev.items) {
    return input;
  }
  if (!prev || input.length !== prev.map.size || input.some((it) => {
    const existing = prev.map.get(it.id);
    return !existing || !areEqual(existing, it);
  })) {
    ref.current = { items: input, map: new Map(input.map((i) => [i.id, i])) };
    return input;
  }
  return prev.items;
}

function useStableItems(items: Item[]): Item[] {
  return useStableArray(items, areItemFieldsEqual);
}

function useStableCategories(cats: Categoria[]): Categoria[] {
  return useStableArray(cats, areCategoriesEqual);
}

function useStableHistory(hist: RegistroDoHistorico[]): RegistroDoHistorico[] {
  return useStableArray(hist, areHistoryRecordsEqual);
}
