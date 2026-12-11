import { dadosDoDocumento, dadosDosDocumentos } from "@/servicos/persistencia/leitura";
import { startTransition, useCallback, useEffect, useState, useRef } from "react";
import { collection, doc, onSnapshot, getDoc } from "@/servicos/persistencia/firestore";
import type { DocumentData, QuerySnapshot } from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import { registrarEventoDeEscrita } from "@/servicos/foraLinha/metricas";
import {
  COLECAO_SALAS,
  caminhoDaSala,
  caminhoDoItem,
  caminhoDaColecaoDeItens,
  caminhoDaColecaoDeItensAntiga,
  caminhoDaColecaoDeHistorico,
  segmentosDaColecaoDeItens,
  segmentosDaColecaoDeItensAntiga,
  segmentosDaColecaoDeHistorico,
} from "@/servicos/persistencia/caminhos";
import { mesclarItensPorVersao } from "@/servicos/persistencia/mesclaDeItens";

import {
  areCategoriesEqual,
  areHistoryRecordsEqual,
  areItemFieldsEqual,
  arePreferencesEqual,
  areRecordsEqual,
  stabilizeIdentical,
} from "@/ganchos/nucleo/comparacaoDeItens";
import { itemDoDocumento } from "@/servicos/persistencia/documentosItem";
import type { Item, Categoria, RegistroDoHistorico } from "@/tipos";
import type { PreferenciasDoUsuario } from "@/servicos/categorizacao/tipos";

export type MotivoDeFimDeSessao = "owner_deleted" | "not_found";

export function useSincronizacaoFirebase(
  idDaSala: string | null,
  onSessionEnd?: (reason: MotivoDeFimDeSessao) => void,
): {
  itens: Item[];
  categorias: Categoria[];
  categoriasCustomizadas: Record<string, string>;
  preferenciasDeCategorizacao: PreferenciasDoUsuario | null;
  historico: RegistroDoHistorico[];
  estaCarregando: boolean;
  estaPronto: boolean;
  idDoDonoDaSala: string | null;
  nomeDoDonoDaSala: string | null;
  erroDeSincronizacao: string | null;
  tentarNovamenteSincronizacao: () => void;
} {
  const [itens, setItens] = useState<Item[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [categoriasCustomizadas, setCustomCategories] = useState<Record<string, string>>({});
  const [preferenciasDeCategorizacao, setCategorizationPreferences] = useState<PreferenciasDoUsuario | null>(null);
  const [historico, setHistorico] = useState<RegistroDoHistorico[]>([]);
  const [estaPronto, setEstaPronto] = useState(false);
  const [estaCarregando, setIsLoading] = useState(true);
  const [idDoDonoDaSala, setIdDoDonoDaSala] = useState<string | null>(null);
  const [nomeDoDonoDaSala, setRoomOwnerName] = useState<string | null>(null);
  const [erroDeSincronizacao, definirErroDeSincronizacao] = useState<string | null>(null);
  const [tentativa, definirTentativa] = useState(0);
  const tentarNovamenteSincronizacao = useCallback(() => definirTentativa((anterior) => anterior + 1), []);

  // Mesmo motivo dos refs abaixo: setState com valor idêntico re-renderiza
  // na primeira chamada após uma mudança real. O snapshot da sala só deve
  // acordar a tela quando o aviso realmente muda.
  const erroDeSincronizacaoRef = useRef(erroDeSincronizacao);
  erroDeSincronizacaoRef.current = erroDeSincronizacao;
  const atualizarErroDeSincronizacao = useCallback((mensagem: string | null) => {
    if (erroDeSincronizacaoRef.current === mensagem) return;
    erroDeSincronizacaoRef.current = mensagem;
    definirErroDeSincronizacao(mensagem);
  }, []);

  // Referencias estaveis: evita reassinar o onSnapshot quando os itens mudam
  const refDeItens = useRef(itens);
  refDeItens.current = itens;
  const refDeCategorias = useRef<Categoria[]>(categorias);
  refDeCategorias.current = categorias;
  const customCategoriesRef = useRef<Record<string, string>>(categoriasCustomizadas);
  customCategoriesRef.current = categoriasCustomizadas;
  const preferencesRef = useRef<PreferenciasDoUsuario | null>(preferenciasDeCategorizacao);
  preferencesRef.current = preferenciasDeCategorizacao;
  const refDoHistorico = useRef<RegistroDoHistorico[]>(historico);
  refDoHistorico.current = historico;
  const refDoDonoDaSala = useRef(idDoDonoDaSala);
  refDoDonoDaSala.current = idDoDonoDaSala;
  const roomOwnerNameRef = useRef(nomeDoDonoDaSala);
  roomOwnerNameRef.current = nomeDoDonoDaSala;
  const refDaProntidao = useRef(estaPronto);
  refDaProntidao.current = estaPronto;
  const isLoadingRef = useRef(estaCarregando);
  isLoadingRef.current = estaCarregando;
  const onSessionEndRef = useRef(onSessionEnd);
  onSessionEndRef.current = onSessionEnd;
  const sharedListIdRef = useRef(idDaSala);
  sharedListIdRef.current = idDaSala;

  useEffect(() => {
    // Isolamento de contexto: o estado da sala ANTERIOR é descartado antes de
    // assinar a nova. Sem este reset, uma troca A -> B mantinha os itens de A
    // na tela com `estaPronto` verdadeiro — janela em que uma edição usaria o
    // caminho da sala B sobre dados de A.
    setEstaPronto(false);
    atualizarErroDeSincronizacao(null);
    setItens([]);
    setCategorias([]);
    setCustomCategories({});
    setCategorizationPreferences(null);
    setHistorico([]);
    setIdDoDonoDaSala(null);
    setRoomOwnerName(null);

    if (!idDaSala || !db) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    let sessionEnded = false;
    let bootstrapConfirmed = false;
    let cancelled = false;
    setIsLoading(true);
    const limiteDoCarregamento = setTimeout(() => {
      if (isMounted && !bootstrapConfirmed && !sessionEnded) {
        atualizarErroDeSincronizacao("A conexão está demorando e a lista ainda não pôde ser carregada.");
      }
    }, 15_000);

    const triggerSessionEnd = (reason: MotivoDeFimDeSessao) => {
      if (isMounted && !sessionEnded && sharedListIdRef.current) {
        sessionEnded = true;
        onSessionEndRef.current?.(reason);
      }
    };

    const handleListenerError = (error: { code: string; message: string }) => {
      console.error("[FirebaseSync] Falha na sincronização da sala:", error);
      if (!isMounted || sessionEnded) return;
      clearTimeout(limiteDoCarregamento);
      setIsLoading(false);
      atualizarErroDeSincronizacao("Não foi possível sincronizar a lista. Verifique sua conexão e tente novamente.");
      if (error.code === "permission-denied") triggerSessionEnd("not_found");
    };

    // Probe room existence instead of fixed grace timer
    getDoc(doc(db, COLECAO_SALAS, idDaSala)).then((snap) => {
      if (!isMounted || cancelled || sessionEnded || bootstrapConfirmed) return;
      if (!snap.exists() || dadosDoDocumento(snap)?.status === "deleted") {
        triggerSessionEnd("not_found");
      }
    }).catch((err) => {
      console.warn("[FirebaseSync] Room probe failed (non-critical):", err);
    });

    const salaDoc = doc(db, COLECAO_SALAS, idDaSala);
    const itemsCol = collection(db, ...segmentosDaColecaoDeItens(idDaSala));
    const itemsAntigaCol = collection(db, ...segmentosDaColecaoDeItensAntiga(idDaSala));
    const historicoCol = collection(db, ...segmentosDaColecaoDeHistorico(idDaSala));

    let salaConfirmedFromServer = false;

    const unsubSala = onSnapshot(salaDoc, { includeMetadataChanges: true }, (snap) => {
      if (!isMounted || sessionEnded) return;

      if (!snap.exists()) {
        if (bootstrapConfirmed) {
          triggerSessionEnd("owner_deleted");
        }
        return;
      }

      const data = dadosDoDocumento(snap);
      if (!data) return;

      if (data.status === "deleted") {
        triggerSessionEnd("owner_deleted");
        return;
      }

      if (!snap.metadata.fromCache) {
        salaConfirmedFromServer = true;
      }

      if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && salaConfirmedFromServer) {
        registrarEventoDeEscrita({ operationId: `snapshot-sala-stale-discard-${Date.now()}`, path: caminhoDaSala(idDaSala), operation: 'updateDoc', timestamp: Date.now(), status: 'skipped', error: 'stale_cache_after_confirmed' });
        return;
      }

      bootstrapConfirmed = true;
      clearTimeout(limiteDoCarregamento);
      atualizarErroDeSincronizacao(null);

      if (Array.isArray(data.categories) && data.categories.length > 0) {
        const candidates = data.categories as Categoria[];
        const stabilized = stabilizeIdentical(refDeCategorias.current, candidates, areCategoriesEqual);
        if (stabilized.changed) {
          startTransition(() => setCategorias(stabilized.items));
        }
      }
      if (data.customCategories && typeof data.customCategories === "object") {
        const candidates = data.customCategories as Record<string, string>;
        if (!areRecordsEqual(customCategoriesRef.current, candidates)) {
          startTransition(() => setCustomCategories(candidates));
        }
      }
      if (data.categorizationPreferences && typeof data.categorizationPreferences === "object") {
        const candidates = data.categorizationPreferences as PreferenciasDoUsuario;
        if (!arePreferencesEqual(preferencesRef.current, candidates)) {
          startTransition(() => setCategorizationPreferences(candidates));
        }
      }
      // NUNCA chamar setState com valor idêntico: o React 18 re-renderiza o
      // componente na primeira chamada idêntica após uma mudança real
      // (fast-bailout só vale quando fiber.lanes === NoLanes).
      const nextOwnerId = data.ownerId ?? null;
      const nextOwnerName = data.ownerName ?? null;
      if (refDoDonoDaSala.current !== nextOwnerId) setIdDoDonoDaSala(nextOwnerId);
      if (roomOwnerNameRef.current !== nextOwnerName) setRoomOwnerName(nextOwnerName);
      if (refDaProntidao.current !== true) setEstaPronto(true);
      if (isLoadingRef.current !== false) setIsLoading(false);
    }, handleListenerError);

    // Transição da Sprint 16: a escrita vai para `itens`, mas a leitura
    // escuta as DUAS coleções e mescla por versão — um PWA antigo em cache
    // continua lendo/escrevendo em `items` sem perder a lista. Guarda por
    // coleção: depois de um snapshot confirmado pelo servidor, descarta os
    // snapshots obsoletos só do cache daquela coleção.
    const ultimosItensPorColecao: Record<"nova" | "antiga", Item[]> = { nova: [], antiga: [] };
    const confirmadoPorColecao: Record<"nova" | "antiga", boolean> = { nova: false, antiga: false };

    const aplicarSnapshotDeItens = (
      qual: "nova" | "antiga",
      caminhoColecao: string,
      snap: QuerySnapshot<DocumentData>,
    ): void => {
      if (!isMounted || sessionEnded) return;

      // Ignora snapshots com escritas locais pendentes — evita a cintilacao na tela
      // causada pela corrida entre o estado local otimista e a confirmacao do servidor
      if (snap.metadata.hasPendingWrites) {
        registrarEventoDeEscrita({ operationId: `snapshot-items-pending-${Date.now()}`, path: caminhoColecao, operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
        return;
      }

      if (!snap.metadata.fromCache) {
        confirmadoPorColecao[qual] = true;
      }

      if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && confirmadoPorColecao[qual]) {
        registrarEventoDeEscrita({ operationId: `snapshot-items-stale-discard-${Date.now()}`, path: caminhoColecao, operation: 'updateDoc', timestamp: Date.now(), status: 'skipped', error: 'stale_cache_after_confirmed' });
        return;
      }

      const currentMap = new Map(refDeItens.current.map((it) => [it.id, it]));

      const remote: Item[] = [];
      for (const d of snap.docs) {
        const data = dadosDoDocumento<Omit<Partial<Item>, "price" | "totalPrice"> & {
          price?: number | null;
          totalPrice?: number | null;
        }>(d);
        const existing = currentMap.get(d.id);
        const incomingVersion = (data.authorityVersion as number | undefined) ?? 0;
        const currentVersion = existing?.authorityVersion ?? 0;

        if (incomingVersion < currentVersion) {
          registrarEventoDeEscrita({ operationId: `snapshot-items-version-stale-${Date.now()}`, path: caminhoDoItem(idDaSala, d.id), operation: 'updateDoc', timestamp: Date.now(), status: 'skipped', error: `version_regression:local=${currentVersion}>snapshot=${incomingVersion}` });
          remote.push(existing!);
          continue;
        }

        remote.push(itemDoDocumento(d.id, data));
      }
      ultimosItensPorColecao[qual] = remote;
      const merged = mesclarItensPorVersao(ultimosItensPorColecao.nova, ultimosItensPorColecao.antiga);
      merged.sort((a, b) => a.createdAt - b.createdAt);

      const stabilized = stabilizeIdentical(refDeItens.current, merged, areItemFieldsEqual);
      if (stabilized.changed) {
        startTransition(() => setItens(stabilized.items));
      }
    };

    const unsubItems = onSnapshot(itemsCol, { includeMetadataChanges: true }, (snap) => aplicarSnapshotDeItens("nova", caminhoDaColecaoDeItens(idDaSala), snap), handleListenerError);
    const unsubItemsAntiga = onSnapshot(itemsAntigaCol, { includeMetadataChanges: true }, (snap) => aplicarSnapshotDeItens("antiga", caminhoDaColecaoDeItensAntiga(idDaSala), snap), handleListenerError);

    let histConfirmedFromServer = false;

    const unsubHistorico = onSnapshot(historicoCol, { includeMetadataChanges: true }, (snap) => {
      if (!isMounted || sessionEnded) return;
      if (snap.metadata.hasPendingWrites) {
        registrarEventoDeEscrita({ operationId: `snapshot-historico-pending-${Date.now()}`, path: caminhoDaColecaoDeHistorico(idDaSala), operation: 'updateDoc', timestamp: Date.now(), status: 'submitted' });
      }

      if (!snap.metadata.fromCache) {
        histConfirmedFromServer = true;
      }

      if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites && histConfirmedFromServer) {
        registrarEventoDeEscrita({ operationId: `snapshot-historico-stale-discard-${Date.now()}`, path: caminhoDaColecaoDeHistorico(idDaSala), operation: 'updateDoc', timestamp: Date.now(), status: 'skipped', error: 'stale_cache_after_confirmed' });
        return;
      }

      const candidates: RegistroDoHistorico[] = dadosDosDocumentos<RegistroDoHistorico>(snap);
      candidates.sort((a, b) => a.id.localeCompare(b.id));
      const stabilized = stabilizeIdentical(refDoHistorico.current, candidates, areHistoryRecordsEqual);
      if (stabilized.changed) {
        startTransition(() => setHistorico(stabilized.items));
      }
    }, handleListenerError);

    return () => {
      isMounted = false;
      cancelled = true;
      clearTimeout(limiteDoCarregamento);
      unsubSala(); unsubItems(); unsubItemsAntiga(); unsubHistorico();
    };
  }, [idDaSala, tentativa, atualizarErroDeSincronizacao]);

  return { itens, categorias, categoriasCustomizadas, preferenciasDeCategorizacao, historico, estaCarregando, estaPronto, idDoDonoDaSala, nomeDoDonoDaSala, erroDeSincronizacao, tentarNovamenteSincronizacao };
}
