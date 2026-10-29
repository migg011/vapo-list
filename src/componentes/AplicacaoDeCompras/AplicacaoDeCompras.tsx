import { Suspense, useCallback, useEffect, useRef, useState, Component, type ReactNode, type ErrorInfo } from 'react';
import { Copy } from 'lucide-react';
import { useAvisoSuperior } from '@/contextos/ContextoDeAvisoSuperior';
import { useIntegridadeDeSessao } from '@/contextos/ContextoDeIntegridadeDeSessao';
import { ModalDeSessaoEncerrada } from '@/componentes/ModalDeSessaoEncerrada/ModalDeSessaoEncerrada';
import { ModalDePreviaEmLote } from '@/componentes/ModalDePreviaEmLote/ModalDePreviaEmLote';
import { reconciliarListaComNfce, adicionarItensDeImpulso } from '@/servicos/nfce/reconciliarListaComNfce';
import { registrarDocumentoDaNfce, ehChaveDeAcessoDuplicada, removerDocumentoDaNfce, atualizarMetadadosDaNfce, dataDeEmissaoPelaChaveDeAcesso } from '@/servicos/nfce/registro';
import { caminhoDoItem, segmentosDoItem } from '@/servicos/persistencia/caminhos';

import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';
import BarraLateral from '@/componentes/BarraLateral/BarraLateral';
import { ModalDeNomeDeExibicao } from '@/componentes/ModalDeNomeDeExibicao/ModalDeNomeDeExibicao';
import { TelaDeIniciacao } from '@/componentes/TelaDeIniciacao/TelaDeIniciacao';
import { useListaDeCompras } from '@/ganchos/nucleo/useListaDeCompras';
import { useShoppingAppState } from '@/componentes/AplicacaoDeCompras/useEstadoDaAplicacao';
import { useShoppingAppHandlers } from '@/componentes/AplicacaoDeCompras/useManipuladoresDaAplicacao';
import { AplicacaoDeComprasModais } from '@/componentes/AplicacaoDeCompras/AplicacaoDeComprasModais';
import { AplicacaoDeComprasLista } from '@/componentes/AplicacaoDeCompras/AplicacaoDeComprasLista';
import { AplicacaoDeComprasRelatorio } from '@/componentes/AplicacaoDeCompras/AplicacaoDeComprasRelatorio';
import {
  AplicacaoDeComprasFinalizacao,
  AplicacaoDeComprasAno,
  AplicacaoDeComprasConfiguracoes,
} from '@/componentes/AplicacaoDeCompras/AplicacaoDeComprasVistas';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/componentes/ui/alert-dialog';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';
import type { SegmentoDeItem } from '@/biblioteca/detectarSegmentosDeItem';
import type { SituacaoDeItemNoLote } from '@/componentes/AplicacaoDeCompras/tipos';
import { montarResumoDoLote } from '@/componentes/AplicacaoDeCompras/resumoDoLote';
import { buscarHtmlDaNfce } from '@/servicos/nfce/consultaDaNfce';
import { gerarIdDeItemDaNfce, gerarIdFugazDoItem } from '@/servicos/nfce/identidadeDoItem';
import type { DadosDaNfce } from '@/servicos/nfce/tipos';
import type { PayloadDeEscrita } from '@/tipos';
import { db } from '@/biblioteca/firebase';
import { doc, setDoc, updateDoc, serverTimestamp, increment, type DocumentData } from '@/servicos/persistencia/firestore';
import { escreverNoFirestore } from '@/servicos/foraLinha/escritaNoFirestore';
import { marcarIncremento, marcarInstante } from '@/servicos/foraLinha/serializador';
import styles from '@/componentes/AplicacaoDeCompras/AplicacaoDeCompras.module.css';
import { marcarSalaAtiva } from '@/biblioteca/utilitariosDoFirebase';
import { validarItemFinanceiro } from '@/utilitarios/validacao/nomeDoItem';
import { inferirValoresFinanceiros } from '@/servicos/financeiro/invariantes';
import { reconciliar, reconciliarPatchCausal } from '@/servicos/financeiro/reconciliador';
import { criarPatchCausal } from '@/servicos/financeiro/patchCausal';

import { normalizarOrdenadoParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import { aoAtualizarDicionario } from "@/servicos/semantico/dicionario";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import { enriquecerItemDoDicionario } from "@/servicos/semantico/gravacaoDeRetorno";
import { carregarPreguizosamente } from "@/utilitarios/carregarPreguizosamente";

const ModalDeItensDeImpulso = carregarPreguizosamente(async () => {
  const modulo = await import('@/componentes/ModalDeItensDeImpulso/ModalDeItensDeImpulso');
  return { default: modulo.ModalDeItensDeImpulso };
});
const ScannerDeNfce = carregarPreguizosamente(async () => {
  const modulo = await import('@/componentes/ScannerDeNfce/ScannerDeNfce');
  return { default: modulo.ScannerDeNfce };
});

type EtapaDoProcessamentoDaNfce = "ocioso" | "buscando" | "interpretando" | "exibindo";

// Referências vazias de módulo: os `?? []` inline criavam um array novo a
// cada render de um modal que recebe memo/efeito por prop — a referência
// única evita o churn (prop vazia é imutável, não precisa de nova).
const SEGMENTOS_EM_LOTE_VAZIOS: SegmentoDeItem[] = [];
const ITENS_DE_IMPULSO_VAZIOS: ItemAnalisado[] = [];

class LazyModalBoundary extends Component<{ children: ReactNode; name: string }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[LazyModalBoundary:${this.props.name}] Falha ao carregar o modal:`, error, info);
  }
  render() { return this.state.hasError ? null : this.props.children; }
}

export default function AplicacaoDeCompras() {
  const { showToast } = useAvisoSuperior();
  const { endSession } = useIntegridadeDeSessao();
  const state = useShoppingAppState();
  const list = useListaDeCompras({ onSessionEnd: endSession });
  const importLockRef = useRef(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [clearAllItemsOpen, setClearAllItemsOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [batchSegments, setBatchSegments] = useState<SegmentoDeItem[] | null>(null);
  const [impulseItems, setImpulseItems] = useState<ItemAnalisado[] | null>(null);
  const [isImportingImpulses, setIsImportingImpulses] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState<{ accessKey: string; existingDate?: string; existingStore?: string; itemCount: number } | null>(null);
  const [nfcTotalValue, setNfcTotalValue] = useState<number | null>(null);
  const [reconcileVersion, setReconcileVersion] = useState(0);
  const [nfcProcessing, setNfcProcessing] = useState<EtapaDoProcessamentoDaNfce>("ocioso");
  const [scannerOpen, setScannerOpen] = useState(false);
  const pendingNFCeDataRef = useRef<DadosDaNfce | null>(null);
  // Resumo da consulta que aguarda o destino quando a nota já é duplicata:
  // alimenta a ação "Atualizar Metadados" com o que a leitura DE AGORA acha.
  const consultaPendenteRef = useRef<{ totalValue?: number; itemCount: number } | null>(null);
  // Chave de acesso da consulta em curso: alimenta os ids determinísticos
  // dos itens da NFC-e (R4 do §11). Sem chave, os ids voltam ao aleatório.
  const chaveDaConsultaAtivaRef = useRef<string | null>(null);
  const nfcProcessingRef = useRef(false);

  // Referencias estaveis para handleBulkImportItem: evita closure obsoleto
  const sharedListIdRef = useRef(list.idDaSala);
  sharedListIdRef.current = list.idDaSala;
  const itemsRef = useRef(list.itens);
  itemsRef.current = list.itens;

  const handleOpenScanner = useCallback(() => {
    if (nfcProcessingRef.current) return;
    setScannerOpen(true);
  }, []);

  const handleQRScan = useCallback(async (data: DadosDaNfce) => {
    if (nfcProcessingRef.current) return;
    nfcProcessingRef.current = true;
    // Consulta nova: a chave da nota anterior sai antes de qualquer tela.
    chaveDaConsultaAtivaRef.current = null;
    setScannerOpen(false);

    setNfcProcessing("buscando");
    try {
      const result = await buscarHtmlDaNfce(data);
      if (result.kind === "success") {
        chaveDaConsultaAtivaRef.current = data.accessKey;
        setNfcProcessing("interpretando");
        const listId = sharedListIdRef.current;

        // Verificar duplicata APENAS se já temos um listId válido (sala selecionada)
        // Sem listId, não há sala para verificar duplicatas - evita falso positivo "__global__"
        if (listId) {
          const dupStatus = ehChaveDeAcessoDuplicada(listId, data.accessKey);
          if (dupStatus.isDuplicate) {
            setDuplicateInfo({
              accessKey: data.accessKey,
              existingDate: dupStatus.existing.purchaseDate,
              existingStore: dupStatus.existing.storeName,
              itemCount: dupStatus.existingItemCount,
            });
            pendingNFCeDataRef.current = data;
            consultaPendenteRef.current = {
              totalValue: result.totalValue,
              itemCount: result.items.length,
            };
            setDuplicateDialogOpen(true);
            return;
          }
        }

        // Registrar NFC-e no registry (com listId ou global para batch)
        registrarDocumentoDaNfce(listId ?? "__global__", {
          accessKey: data.accessKey,
          state: data.state,
          stateName: data.stateName,
          qrUrl: data.url,
          itemCount: result.items.length,
        });

        setNfcTotalValue(result.totalValue ?? null);

        if (!listId) {
          setBatchSegments(result.items.map(item => ({ raw: item.name, parsed: item })));
          setNfcProcessing("ocioso");
          nfcProcessingRef.current = false;
          return;
        }
        setNfcProcessing("exibindo");
        const { matched, impulses } = await reconciliarListaComNfce(
          result.items,
          itemsRef.current,
          listId,
        );
        if (matched.length > 0) {
          const msg = `${matched.length} ${matched.length === 1 ? "item atualizado" : "itens atualizados"} automaticamente`;
          showToast(msg, "sucesso", 3000);
        }
        if (impulses.length > 0) {
          setImpulseItems(impulses);
        }
      } else if (result.kind === "unavailable") {
        showToast("SEFAZ indisponível no momento", "aviso", 5000);
      } else {
        showToast(result.error, "erro", 5000);
      }
    } catch (erro) {
      registrarDegradacao({
        modulo: "AplicacaoDeCompras",
        mensagem: "Falha inesperada ao consultar a NFC-e.",
        causa: erro,
      });
      showToast("Erro inesperado ao consultar NFC-e", "erro");
    } finally {
      setNfcProcessing("ocioso");
      nfcProcessingRef.current = false;
    }
  }, [showToast]);

  const handlers = useShoppingAppHandlers(list);

  // Semantic write-back: quando o dicionário é atualizado, aplica enrichment aos itens
  useEffect(() => {
    const listId = sharedListIdRef.current;
    if (!listId) return;
    const unsub = aoAtualizarDicionario((entry) => {
      const fp = entry.canonicalFingerprint;
      const currentItems = itemsRef.current;
      for (const item of currentItems) {
        const itemFp = gerarFingerprintComoTexto(item.name);
        if (itemFp === fp) {
        enriquecerItemDoDicionario(item, entry, listId).then((res) => {
          if (res.applied) {
            /* enrichment applied silently */
          } else if (res.reason) {
            // O gravador recusou o retorno ("sem_alteracoes" é o caso normal).
            registrarDegradacao({
              modulo: "AplicacaoDeCompras",
              mensagem: `O retorno do dicionário não foi gravado no item "${item.name}" (${res.reason}).`,
              chave: "gravacao-do-retorno-recusada",
            });
          }
        }).catch((erro) => registrarDegradacao({
          modulo: "AplicacaoDeCompras",
          mensagem: `A gravação do retorno do dicionário falhou no item "${item.name}".`,
          causa: erro,
          chave: "gravacao-do-retorno-recusada",
        }));
        }
      }
    });
    return unsub;
  }, []);

  const handleBulkImportItem = useCallback(async (item: ItemAnalisado, indiceDaLinha?: number): Promise<SituacaoDeItemNoLote> => {
    const listId = sharedListIdRef.current;
    if (!listId || importLockRef.current) {
      registrarDegradacao({
        modulo: "AplicacaoDeCompras",
        mensagem: "A importação em lote foi ignorada: sem sala ativa ou com o lock de importação ocupado.",
        chave: "lote-sem-sala",
      });
      return "recusado";
    }
    importLockRef.current = true;
    try {
      const validation = validarItemFinanceiro(item.price, item.qty);
      if (!validation.valid) {
        registrarDegradacao({
          modulo: "AplicacaoDeCompras",
          mensagem: `Item do lote recusado pela validação financeira: ${validation.error}.`,
        });
        return "recusado";
      }

      let finalPrice = validation.price;
      let finalQty = validation.qty;
      let totalPrice: number | null = item.totalPrice ?? null;

      if (totalPrice === null && item.rawPrices && item.rawPrices.length > 0) {
        const inferred = inferirValoresFinanceiros({
          name: item.name,
          qty: validation.qty,
          rawPrices: item.rawPrices,
          price: validation.price ?? undefined,
        });
        finalPrice = inferred.precoUnitario ?? finalPrice;
        finalQty = inferred.quantidade;
        totalPrice = inferred.totalPrice;
      }

      const key = normalizarOrdenadoParaDeduplicar(item.name);
      const existing = itemsRef.current.find((it) => normalizarOrdenadoParaDeduplicar(it.name) === key);

      if (
        totalPrice !== null &&
        finalPrice !== null &&
        Number.isFinite(finalPrice) &&
        finalPrice >= 0 &&
        Number.isFinite(finalQty) &&
        finalQty > 0
      ) {
        const recomputed = finalPrice * finalQty;
        if (Math.abs(recomputed - totalPrice) > 0.02) {
          console.warn(
            `[FinancialAssertion] Pre-persist invariant violation: qty×price=${recomputed} ≠ totalPrice=${totalPrice}`,
            { item, finalPrice, finalQty, totalPrice },
          );
        }
      }

      let situacao: SituacaoDeItemNoLote;
      if (existing) {
        const causal = criarPatchCausal(existing, 'bulk_import', { qty: existing.qty + finalQty, price: finalPrice ?? null });
        const reconciled = reconciliarPatchCausal(existing, causal);
        if ('descartado' in reconciled) {
          registrarDegradacao({
            modulo: "AplicacaoDeCompras",
            mensagem: `O lote descartou a atualização do item "${item.name}" (${reconciled.motivo}).`,
          });
          return "recusado";
        }
        const markerData: PayloadDeEscrita = {
          ...reconciled.payloadDeEscrita,
          qty: marcarIncremento(finalQty) as unknown as number,
          status: 'pending',
        };
        if (markerData.authorityVersion !== undefined) {
          markerData.authorityVersion = causal.authorityVersion;
        }
        markerData.originId = causal.originId;

        const result = await escreverNoFirestore({
          caminho: caminhoDoItem(listId, existing.id),
          operacao: 'updateDoc',
          dados: markerData,
          escritaDireta: () => {
            const directUpdate: PayloadDeEscrita = {
              qty: increment(finalQty) as unknown as number,
              price: reconciled.payloadDeEscrita.price as number | null ?? null,
              totalPrice: reconciled.payloadDeEscrita.totalPrice as number | null ?? null,
              status: 'pending',
              authorityVersion: causal.authorityVersion,
              originId: causal.originId,
              updatedAt: serverTimestamp(),
            };
            if (!db) throw new Error('Firestore não inicializado');
            return updateDoc(doc(db, ...segmentosDoItem(listId, existing.id)), directUpdate as DocumentData);
          },
          ...{ prioridade: 'critical', chaveDeDeduplicacao: `merge:${existing.id}`, deveEnfileirarNoErro: (err) => !String(err).includes('not found') },
        });
        if (result.kind === 'error' && !String(result.error).includes('not found')) {
          console.warn(`[handleBulkImportItem] Erro ao atualizar "${item.name}"`, result.error);
        }
        situacao = 'mesclado';
      } else {
        // R4 (§11): com a chave da consulta em curso + o índice da linha, o
        // reimport da mesma nota sobrescreve o mesmo documento em vez de
        // duplicar; sem chave o id continua aleatório (comportamento atual).
        const chave = chaveDaConsultaAtivaRef.current;
        const itemId =
          chave && indiceDaLinha !== undefined
            ? gerarIdDeItemDaNfce(chave, indiceDaLinha)
            : gerarIdFugazDoItem();
        const fin = reconciliar(
          { qty: 1, price: null, totalPrice: null },
          { qty: finalQty, price: finalPrice ?? null },
        );
        const markerPayload: PayloadDeEscrita = {
          id: itemId, name: item.name, categoryId: item.categoryId,
          qty: finalQty, price: finalPrice,
          status: 'pending', createdAt: marcarInstante(),
        };
        if (fin.totalPrice !== null) markerPayload.totalPrice = fin.totalPrice;
        if (item.rawName) markerPayload.rawName = item.rawName;

        const result = await escreverNoFirestore({
          caminho: caminhoDoItem(listId, itemId),
          operacao: 'setDoc',
          dados: markerPayload,
          escritaDireta: () => {
            const directPayload: PayloadDeEscrita = {
              id: itemId, name: item.name, categoryId: item.categoryId,
              qty: finalQty, price: finalPrice,
              status: 'pending', createdAt: serverTimestamp(),
            };
            if (fin.totalPrice !== null) directPayload.totalPrice = fin.totalPrice;
            if (item.rawName) directPayload.rawName = item.rawName;
            if (!db) throw new Error('Firestore não inicializado');
            return setDoc(doc(db, ...segmentosDoItem(listId, itemId)), directPayload as DocumentData);
          },
          ...{ prioridade: 'critical', chaveDeDeduplicacao: `item:${itemId}` },
        });
        if (result.kind === 'error' && !String(result.error).includes('not found')) {
          console.warn(`[handleBulkImportItem] Erro ao adicionar "${item.name}"`, result.error);
        }
        situacao = 'importado';
      }
      marcarSalaAtiva(listId);
      return situacao;
    } finally {
      importLockRef.current = false;
    }
  }, []);

  const handleConfirmDelete = async () => {
    const ok = await list.apagarSala();
    if (ok) {
      list.sairDaSala();
    }
  };

  const handleConfirmLeave = () => {
    list.sairDaSala();
  };

  const handleConfirmClearAll = async () => {
    await list.limparTudo();
    setClearAllItemsOpen(false);
  };

  const handleCreateRoom = async () => {
    if (isCreating) return;
    setIsCreating(true);
    try {
      await list.criarSala();
    } catch (err) {
      console.error("[Sala] Falha ao criar a sala:", err);
      showToast("Erro ao criar lista", "erro");
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinRoom = async (code: string) => {
    if (isJoining) return;
    setIsJoining(true);
    try {
      await list.entrarNaSala(code);
      showToast("Conectado à sala", "sucesso");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao entrar na sala";
      registrarDegradacao({
        modulo: "AplicacaoDeCompras",
        mensagem: "Falha ao entrar na sala.",
        causa: err,
      });
      showToast(message, "erro");
    } finally {
      setIsJoining(false);
    }
  };

  const handleMultiDetect = useCallback((segments: SegmentoDeItem[]) => {
    setBatchSegments(segments);
  }, []);

  const handleBatchConfirm = useCallback(async (items: ItemAnalisado[]) => {
    // Cada situação é contada: o resumo denuncia os itens que a validação
    // financeira recusou, em vez de contar tudo como importado (bug antigo
    // do resumo do lote).
    let importados = 0;
    let mesclados = 0;
    let recusados = 0;
    for (const [indice, item] of items.entries()) {
      try {
        const situacao = await handleBulkImportItem(item, indice);
        if (situacao === "importado") importados++;
        else if (situacao === "mesclado") mesclados++;
        else recusados++;
      } catch (erro) {
        // A falha de um item não interrompe o lote: o resumo avisa o usuário.
        registrarDegradacao({
          modulo: "AplicacaoDeCompras",
          mensagem: "Falha ao importar um item do lote.",
          causa: erro,
        });
        recusados++;
      }
    }
    const resumo = montarResumoDoLote({ importados, mesclados, recusados });
    if (resumo) {
      showToast(resumo.texto, resumo.tipo, 4000);
    }
    setBatchSegments(null);
  }, [handleBulkImportItem, showToast]);

  const handleAddImpulses = useCallback(async (items: ItemAnalisado[]) => {
    const listId = sharedListIdRef.current;
    if (!listId || isImportingImpulses) return;
    setIsImportingImpulses(true);
    try {
      await adicionarItensDeImpulso(items, listId, chaveDaConsultaAtivaRef.current ?? undefined);
      setReconcileVersion(v => v + 1);
      // Adia a atualizacao da interface para o proximo quadro: evita travadas com listas grandes
      requestAnimationFrame(() => {
        showToast(`${items.length} ${items.length === 1 ? "item adicionado" : "itens adicionados"} ao histórico`, "sucesso", 3000);
        setImpulseItems(null);
        setIsImportingImpulses(false);
      });
    } catch (erro) {
      registrarDegradacao({
        modulo: "AplicacaoDeCompras",
        mensagem: "Falha ao adicionar os itens de impulso.",
        causa: erro,
      });
      requestAnimationFrame(() => {
        showToast("Erro ao adicionar itens", "erro");
        setIsImportingImpulses(false);
      });
    }
  }, [showToast, isImportingImpulses]);

  const handleDiscardImpulses = useCallback(() => {
    setImpulseItems(null);
  }, []);

  const handleBatchCancel = useCallback(() => {
    setBatchSegments(null);
  }, []);

  const handleDuplicateReprocess = useCallback(() => {
    setDuplicateDialogOpen(false);
    const data = pendingNFCeDataRef.current;
    if (data) {
      pendingNFCeDataRef.current = null;
      consultaPendenteRef.current = null;
      chaveDaConsultaAtivaRef.current = null;
      setDuplicateInfo(null);
      const listId = sharedListIdRef.current;
      if (listId) {
        removerDocumentoDaNfce(listId, data.accessKey);
      }
      handleQRScan(data);
    }
  }, [handleQRScan]);

  const handleDuplicateCancel = useCallback(() => {
    setDuplicateDialogOpen(false);
    pendingNFCeDataRef.current = null;
    consultaPendenteRef.current = null;
    chaveDaConsultaAtivaRef.current = null;
    setDuplicateInfo(null);
    showToast("Importação cancelada", "informacao", 2000);
  }, [showToast]);

  const handleDuplicateUpdateMetadata = useCallback(() => {
    setDuplicateDialogOpen(false);
    const data = pendingNFCeDataRef.current;
    const consultaPendente = consultaPendenteRef.current;
    pendingNFCeDataRef.current = null;
    consultaPendenteRef.current = null;
    chaveDaConsultaAtivaRef.current = null;
    setDuplicateInfo(null);

    const listId = sharedListIdRef.current;
    const atualizacao: { purchaseDate?: string; totalValue?: number; itemCount?: number } = {};
    if (data) {
      // A data de emissão vem da própria chave (mês): o que a nota completa
      // teria de mais - nome do estabelecimento, dia - não é extraído aqui.
      const dataDeEmissao = dataDeEmissaoPelaChaveDeAcesso(data.accessKey);
      if (dataDeEmissao) atualizacao.purchaseDate = dataDeEmissao;
    }
    if (consultaPendente?.totalValue !== undefined) atualizacao.totalValue = consultaPendente.totalValue;
    if (consultaPendente?.itemCount !== undefined) atualizacao.itemCount = consultaPendente.itemCount;

    if (!data || !listId || Object.keys(atualizacao).length === 0) {
      showToast("Nada a atualizar nos metadados", "informacao", 2000);
      return;
    }

    const resultado = atualizarMetadadosDaNfce(listId, data.accessKey, atualizacao);
    if (resultado.ok) {
      showToast("Metadados atualizados", "sucesso", 2000);
    } else {
      registrarDegradacao({
        modulo: "AplicacaoDeCompras",
        mensagem: `A atualização de metadados da NFC-e ${data.accessKey} falhou: ${String(resultado.error)}.`,
        causa: resultado.error,
      });
      showToast("Não foi possível atualizar os metadados", "erro", 3000);
    }
  }, [showToast]);

  if (list.estaInicializando) {
    return (
      <>
        <ModalDeNomeDeExibicao
          open={!list.nomeDeExibicao}
          onConfirm={list.definirNomeDeExibicao}
        />
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="animate-pulse text-muted-foreground">Carregando...</div>
        </div>
        <ModalDeSessaoEncerrada />
      </>
    );
  }

  if (!list.idDaSala) {
    return (
      <>
        <ModalDeNomeDeExibicao
          open={!list.nomeDeExibicao}
          onConfirm={list.definirNomeDeExibicao}
        />
        <TelaDeIniciacao
          onCreate={handleCreateRoom}
          onJoin={handleJoinRoom}
          isCreating={isCreating}
          isJoining={isJoining}
          canCreate={Boolean(list.nomeDeExibicao)}
        />
        <ModalDeSessaoEncerrada />
      </>
    );
  }

  return (
    <div className={styles.app}>
      {nfcProcessing !== "ocioso" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 rounded-xl bg-card p-8 shadow-2xl border border-border">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-muted border-t-primary" />
            <div className="text-center space-y-1">
              <p className="text-sm font-medium text-foreground">
                {nfcProcessing === "buscando" && "Lendo dados da NFC-e..."}
                {nfcProcessing === "interpretando" && "Processando itens..."}
                {nfcProcessing === "exibindo" && "Finalizando lista..."}
              </p>
              <p className="text-xs text-muted-foreground">
                Aguarde, nao feche esta tela
              </p>
            </div>
          </div>
        </div>
      )}

      <ModalDeNomeDeExibicao
        open={!list.nomeDeExibicao}
        onConfirm={list.definirNomeDeExibicao}
      />

      <BarraLateral
        open={state.sidebar.open}
        onOpenChange={state.sidebar.setOpen}
        current={state.views.current}
        onNavigate={state.views.set}
        onExportPDF={handlers.handleExportPDF}
        listId={list.idDaSala ?? undefined}
        onCopyCode={handlers.handleCopyCode}
        onDeleteList={() => setDeleteDialogOpen(true)}
        onLeaveList={() => setLeaveDialogOpen(true)}
        ehDono={list.ehDono}
        ownerName={list.nomeDoDonoDaSala}
        onResetItems={() => state.modals.reset.setOpen(true)}
        onClearAllItems={() => setClearAllItemsOpen(true)}
        onMarkAllBought={() => list.marcarTudoComoComprado()}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lista permanentemente?</AlertDialogTitle>
            <AlertDialogDescription>
              Você é o proprietário desta lista. Ao sair, todos os dados compartilhados serão removidos para todos os participantes, incluindo itens, histórico mensal e relatórios financeiros. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={list.estaApagando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={list.estaApagando}
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {list.estaApagando ? "Excluindo..." : "Excluir para todos"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
        <AlertDialogContent className="rounded-2xl p-6 max-w-sm">
          <AlertDialogHeader className="items-center text-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Copy className="h-5 w-5 text-muted-foreground" />
            </div>
            <AlertDialogTitle className="text-lg">NFC-e ja importada</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed">
              {duplicateInfo && duplicateInfo.itemCount > 0
                ? `Esta nota ja foi importada anteriormente${duplicateInfo.existingDate ? ` em ${duplicateInfo.existingDate}` : ""}${duplicateInfo.existingStore ? ` (${duplicateInfo.existingStore})` : ""} com ${duplicateInfo.itemCount} item(ns).`
                : "Esta nota fiscal foi identificada no sistema, mas nenhum item foi computado ainda."}
              {" "}O que voce deseja fazer?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-col">
            <AlertDialogAction
              onClick={handleDuplicateReprocess}
              className="w-full bg-emerald-600 text-white font-semibold hover:bg-emerald-700 border-0"
            >
              Reprocessar
            </AlertDialogAction>
            <AlertDialogAction
              onClick={handleDuplicateUpdateMetadata}
              className="w-full bg-transparent border border-emerald-500/40 text-emerald-400 font-medium hover:bg-emerald-500/10"
            >
              Atualizar Metadados
            </AlertDialogAction>
            <AlertDialogCancel
              onClick={handleDuplicateCancel}
              className="w-full bg-transparent border-0 text-zinc-400 font-normal hover:text-zinc-200 hover:bg-white/5"
            >
              Cancelar
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={leaveDialogOpen} onOpenChange={setLeaveDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair da lista?</AlertDialogTitle>
            <AlertDialogDescription>
              Você deixará de acompanhar esta lista compartilhada. Os itens continuarão disponíveis para os outros participantes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmLeave}>
              Sair da lista
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {state.views.isList && (
        <AplicacaoDeComprasLista
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onAddCategory={() => state.modals.newCategory.setOpen(true)}
          onAdd={handlers.handleAdd}
          onRequestReset={() => state.modals.reset.setOpen(true)}
          onRequestClearAll={() => setClearAllItemsOpen(true)}
          onRequestRemove={(item) => state.modals.removerItem.setItem(item)}
          itemHandlers={handlers.itemHandlers}
          onAddItem={handleBulkImportItem}
          onMultiDetect={handleMultiDetect}
          onFinalizeClick={() => state.views.set('finalize')}
          onReportClick={() => state.views.set('report')}
          onHistoryClick={() => state.views.set('year')}
          onExportPDF={handlers.handleExportPDF}
          onOpenScanner={handleOpenScanner}
          hasRecurring={false}
          recurringCount={0}
          onShowRecurring={() => {}}
          nfcTotalValue={nfcTotalValue}
          reconcileVersion={reconcileVersion}
        />
      )}

      {state.views.isReport && (
        <AplicacaoDeComprasRelatorio list={list} onMenuClick={() => state.sidebar.setOpen(true)} onCartClick={() => state.views.set('list')} />
      )}

      {state.views.isFinalize && (
        <AplicacaoDeComprasFinalizacao
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          onFinalizeMonth={(monthKey) => handlers.handleFinalizeMonth(
            (record) => state.modals.overwriteMonth.setRecord(record),
            (data) => state.modals.clearAfterFinalize.setData(data),
            monthKey,
          )}
          onRemoveRecord={handlers.handleRemoveHistoryRecord}
        />
      )}

      {state.views.isYear && (
        <AplicacaoDeComprasAno
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          yearSelected={state.filters.yearSelected}
          onYearChange={state.filters.setYearSelected}
        />
      )}

      {state.views.isSettings && (
        <AplicacaoDeComprasConfiguracoes
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          onResetCustomCategories={handlers.handleResetCustomCategories}
          onExportPDF={handlers.handleExportPDF}
          onRemoveCategory={handlers.handleRemoveCategory}
        />
      )}

      <AplicacaoDeComprasModais
        resetOpen={state.modals.reset.open}
        onResetClose={() => state.modals.reset.setOpen(false)}
        onResetConfirm={() => { handlers.handleConfirmReset(); state.modals.reset.setOpen(false); }}
        newCatOpen={state.modals.newCategory.open}
        newCatName={state.modals.newCategory.name}
        onNewCatClose={() => state.modals.newCategory.setOpen(false)}
        onNewCatNameChange={state.modals.newCategory.setName}
        onNewCatConfirm={() => {
          if (handlers.handleCreateCategory(state.modals.newCategory.name)) {
            state.modals.newCategory.setOpen(false);
            state.modals.newCategory.setName('');
          }
        }}
        removeItemOpen={state.modals.removerItem.open}
        removerItem={state.modals.removerItem.item}
        onRemoveItemClose={() => state.modals.removerItem.setItem(null)}
        onRemoveItemConfirm={() => { handlers.handleConfirmRemove(state.modals.removerItem.item); state.modals.removerItem.setItem(null); }}
        mesAlterado={list.mesAlterado}
        onMonthChangeClose={(clear) => list.confirmarAlteracaoDoMes(clear)}
        overwriteOpen={state.modals.overwriteMonth.open}
        overwriteRecord={state.modals.overwriteMonth.record}
        onOverwriteClose={() => state.modals.overwriteMonth.setRecord(null)}
        onOverwriteConfirm={() => { handlers.handleConfirmOverwrite(); state.modals.overwriteMonth.setRecord(null); }}
        clearAfterFinalizeOpen={state.modals.clearAfterFinalize.open}
        clearAfterFinalizeMonth={state.modals.clearAfterFinalize.data?.monthName ?? null}
        onClearAfterFinalizeClose={() => state.modals.clearAfterFinalize.setData(null)}
        onClearAfterFinalizeConfirm={async () => { await handlers.handleConfirmClearAfterFinalize(); state.modals.clearAfterFinalize.setData(null); }}
        clearAllItemsOpen={clearAllItemsOpen}
        onClearAllItemsClose={() => setClearAllItemsOpen(false)}
        onClearAllItemsConfirm={handleConfirmClearAll}
      />
      <ModalDeSessaoEncerrada />
      <ModalDePreviaEmLote
        open={batchSegments !== null}
        onOpenChange={(open) => { if (!open) handleBatchCancel(); }}
        items={batchSegments ?? SEGMENTOS_EM_LOTE_VAZIOS}
        onConfirm={handleBatchConfirm}
        onCancel={handleBatchCancel}
      />
      <LazyModalBoundary name="ModalDeItensDeImpulso">
        <Suspense fallback={null}>
          <ModalDeItensDeImpulso
            open={impulseItems !== null}
            onOpenChange={(open) => { if (!open && !isImportingImpulses) setImpulseItems(null); }}
            items={impulseItems ?? ITENS_DE_IMPULSO_VAZIOS}
            onAddToHistory={handleAddImpulses}
            onDiscard={handleDiscardImpulses}
          />
        </Suspense>
      </LazyModalBoundary>
      <LazyModalBoundary name="ScannerDeNfce">
        <Suspense fallback={null}>
          <ScannerDeNfce
            open={scannerOpen}
            onOpenChange={setScannerOpen}
            onScan={handleQRScan}
          />
        </Suspense>
      </LazyModalBoundary>
    </div>
  );
}
