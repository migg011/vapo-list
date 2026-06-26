import { Suspense, lazy, useCallback, useEffect, useRef, useState, Component, type ReactNode, type ErrorInfo } from 'react';
import { Copy } from 'lucide-react';
import { useTopToast } from '@/contexts/TopToastContext';
import { useSessionIntegrity } from '@/contexts/SessionIntegrityContext';
import { SessionEndedModal } from '@/components/SessionEndedModal';
import { BatchPreviewModal } from '@/components/BatchPreviewModal';
import { reconcileListWithNFCe, addImpulseItems } from '@/services/nfce/reconcileListWithNFCe';
import { registerNFCeDocument, isDuplicateAccessKey, removeNFCeDocument } from '@/services/nfce/registry';
import { cacheNormalization } from '@/services/nfce/normalizationCache';
import { categorizeBulk } from '@/services/categorization/categorizer';
import { DEFAULT_CATEGORIES } from '@/constants/categories';
import AppSidebar from '../AppSidebar/AppSidebar';
import { DisplayNameModal } from '../DisplayNameModal';
import { OnboardingView } from '../OnboardingView';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useShoppingAppState } from './useShoppingAppState';
import { useShoppingAppHandlers } from './useShoppingAppHandlers';
import { ShoppingAppModals } from './ShoppingAppModals';
import { ShoppingAppListView } from './ShoppingAppListView';
import { ShoppingAppReportView } from './ShoppingAppReportView';
import {
  ShoppingAppFinalizeView,
  ShoppingAppYearView,
  ShoppingAppSettingsView,
} from './ShoppingAppViews';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';
import type { ParsedItem } from '@/lib/parseSimpleList';
import type { ItemSegment } from '@/lib/detectItemSegments';
import { fetchNFCeHtml } from '@/services/nfce/nfceLookup';
import type { NFCeData } from '@/services/nfce/types';
import { db } from '@/lib/firebase';
import { doc, setDoc, updateDoc, serverTimestamp, increment, type DocumentData } from 'firebase/firestore';
import { writeThrough } from '@/services/offline/writeThrough';
import { markIncrement, markTimestamp } from '@/services/offline/serializer';
import styles from './ShoppingApp.module.css';
import { touchRoom } from '@/lib/firebaseUtils';
import { validateFinancialItem } from '@/utils/validation/validateItemName';
import { inferFinancialValues } from '@/services/financial/invariant';
import { reconcile, snapshotFromItem, reconcileCausalPatch } from '@/services/financial/reconciliator';
import { createCausalPatch } from '@/services/financial/causalPatch';

import { normalizeForDedupSorted } from "@/lib/textUtils";
import { onDictionaryUpdate } from "@/services/semantic/dictionary";
import { generateFingerprintString } from "@/services/semantic/fingerprint";
import { enrichItemFromDictionary } from "@/services/semantic/enrichment/writeback";
import { setActiveItems } from "@/services/semantic/activeList";
import { useRecurringItems } from "@/hooks/useRecurringItems";
import type { SuggestedItem } from "@/services/analytics/getRecurrentItems";
import { RecurringItemsModal } from "@/components/RecurringItemsModal";
import { createItemPayload } from "@/utils/validation/firestorePayloadValidator";
import { ITEM_STATUS } from "@/constants/categories";
import type { WritePayload } from "@/types";

const NFCeScannerModal = lazy(() => import('@/components/NFCeScanner/NFCeScannerModal').then(m => ({ default: m.NFCeScannerModal })));
const ImpulseItemsModal = lazy(() => import('@/components/NFCeScanner/ImpulseItemsModal').then(m => ({ default: m.ImpulseItemsModal })));

type NFCeProcessingStage = "idle" | "fetch" | "parse" | "render";

class LazyModalBoundary extends Component<{ children: ReactNode; name: string }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[LazyModalBoundary:${this.props.name}] Chunk load failed:`, error, info);
  }
  render() { return this.state.hasError ? null : this.props.children; }
}

export default function ShoppingApp() {
  const { showToast } = useTopToast();
  const { endSession } = useSessionIntegrity();
  const state = useShoppingAppState();
  const list = useShoppingList({ onSessionEnd: endSession });
  const importLockRef = useRef(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [clearAllItemsOpen, setClearAllItemsOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [batchSegments, setBatchSegments] = useState<ItemSegment[] | null>(null);
  const [impulseItems, setImpulseItems] = useState<ParsedItem[] | null>(null);
  const [isImportingImpulses, setIsImportingImpulses] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState<{ accessKey: string; existingDate?: string; existingStore?: string; itemCount: number } | null>(null);
  const [nfcTotalValue, setNfcTotalValue] = useState<number | null>(null);
  const [reconcileVersion, setReconcileVersion] = useState(0);
  const [nfcProcessing, setNfcProcessing] = useState<NFCeProcessingStage>("idle");
  const pendingNFCeDataRef = useRef<NFCeData | null>(null);
  const nfcProcessingRef = useRef(false);

  // Stable refs for handleBulkImportItem — avoids stale closure
  const sharedListIdRef = useRef(list.sharedListId);
  sharedListIdRef.current = list.sharedListId;
  const itemsRef = useRef(list.items);
  itemsRef.current = list.items;

  const handleOpenScanner = useCallback(() => {
    if (nfcProcessingRef.current) return;
    setImpulseItems(null);
    setDuplicateDialogOpen(false);
    setDuplicateInfo(null);
    setNfcTotalValue(null);
    pendingNFCeDataRef.current = null;
    setScannerOpen(true);
  }, []);

  const handleQRScan = useCallback(async (data: NFCeData) => {
    if (nfcProcessingRef.current) return;
    nfcProcessingRef.current = true;
    console.log("[DIAG:handleQRScan] INÍCIO - accessKey:", data.accessKey, "listId:", sharedListIdRef.current);
    console.log("[DIAG:handleQRScan] Estado da lista no momento:", { itemsCount: itemsRef.current?.length, listId: sharedListIdRef.current });

    setScannerOpen(false);
    setNfcProcessing("fetch");
    try {
      const result = await fetchNFCeHtml(data);
      console.log("[DIAG:handleQRScan] fetchNFCeHtml resultou em:", result.kind, result.kind === "success" ? `${result.items.length} itens, totalValue: ${result.totalValue}` : "");
      if (result.kind === "success") {
        setNfcProcessing("parse");
        const listId = sharedListIdRef.current;

        // Verificar duplicata APENAS se já temos um listId válido (sala selecionada)
        // Sem listId, não há sala para verificar duplicatas - evita falso positivo "__global__"
        if (listId) {
          console.log("[DIAG:handleQRScan] Verificando duplicata - listId:", listId, "accessKey:", data.accessKey);
          const dupStatus = isDuplicateAccessKey(listId, data.accessKey);
          console.log("[DIAG:handleQRScan] Resultado duplicata:", JSON.stringify(dupStatus));
          if (dupStatus.isDuplicate) {
            console.log("[DIAG:handleQRScan] DUPLICATA DETECTADA - motivo:", `Chave ${data.accessKey} já registrada na sala ${listId} em ${dupStatus.existing?.purchaseDate}`);
            setDuplicateInfo({
              accessKey: data.accessKey,
              existingDate: dupStatus.existing.purchaseDate,
              existingStore: dupStatus.existing.storeName,
              itemCount: dupStatus.existingItemCount,
            });
            pendingNFCeDataRef.current = data;
            setDuplicateDialogOpen(true);
            return;
          }
          console.log("[DIAG:handleQRScan] Nenhuma duplicata encontrada, prosseguindo");
        } else {
          console.log("[DIAG:handleQRScan] Sem listId (modo batch), pulando verificação de duplicata");
        }

        // Registrar NFC-e no registry (com listId ou global para batch)
        registerNFCeDocument(listId ?? "__global__", {
          accessKey: data.accessKey,
          state: data.state,
          stateName: data.stateName,
          qrUrl: data.url,
          itemCount: result.items.length,
        });

        // Popular cache de normalização para cada item
        if (listId) {
          for (const item of result.items) {
            if (item.rawName) {
              const fp = generateFingerprintString(item.name);
              const catLabel = DEFAULT_CATEGORIES.find((c) => c.id === item.categoryId)?.name ?? "outros";
              cacheNormalization(listId, item.rawName, item.name, item.categoryId, catLabel, fp);
            }
          }
        }

        setNfcTotalValue(result.totalValue);

        if (!listId) {
          console.log("[DIAG:handleQRScan] Modo batch - setando batchSegments com", result.items.length, "itens");
          setBatchSegments(result.items.map(item => ({ raw: item.name, parsed: item })));
          setNfcProcessing("idle");
          nfcProcessingRef.current = false;
          return;
        }
        setNfcProcessing("render");
        const { matched, impulses } = await reconcileListWithNFCe(
          result.items,
          itemsRef.current,
          listId,
        );
        console.log("[DIAG:handleQRScan] Reconciliação completa - matched:", matched.length, "impulses:", impulses.length);
        if (matched.length > 0) {
          const msg = `${matched.length} ${matched.length === 1 ? "item atualizado" : "itens atualizados"} automaticamente`;
          showToast(msg, "success", 3000);
        }
        if (impulses.length > 0) {
          setImpulseItems(impulses);
        }
      } else if (result.kind === "unavailable") {
        showToast("SEFAZ indisponível no momento", "warning", 5000);
      } else {
        showToast(result.error, "error", 5000);
      }
    } catch {
      showToast("Erro inesperado ao consultar NFC-e", "error");
    } finally {
      setNfcProcessing("idle");
      nfcProcessingRef.current = false;
    }
  }, [showToast]);

  const handlers = useShoppingAppHandlers(list);
  const recurringItems = useRecurringItems(list.sharedListId, 6);

  const hasHistory = list.history.length > 0;
  const recurringShownRef = useRef(false);
  const recurringShownRoomRef = useRef<string | null>(null);
  useEffect(() => {
    if (list.sharedListId && recurringShownRoomRef.current !== list.sharedListId) {
      recurringShownRef.current = false;
      recurringShownRoomRef.current = list.sharedListId;
    }
    if (
      !recurringShownRef.current &&
      list.sharedListId &&
      !list.isLoading &&
      list.items.length === 0 &&
      hasHistory &&
      !localStorage.getItem(`vapo_list:dismiss_recurrent:${list.sharedListId}`)
    ) {
      recurringShownRef.current = true;
      recurringItems.activate();
      state.modals.recurring.setOpen(true);
    }
  }, [list.sharedListId, list.isLoading, list.items.length, hasHistory, recurringItems, state.modals.recurring]);

  useEffect(() => {
    if (state.modals.recurring.open) {
      recurringItems.activate();
    }
  }, [state.modals.recurring.open, recurringItems.activate, recurringItems]);

  useEffect(() => {
    setActiveItems(list.items);
  }, [list.items]);

  const handleAddRecurringItem = useCallback(async (item: SuggestedItem): Promise<boolean> => {
    const listId = list.sharedListId;
    if (!listId) return false;
    const key = normalizeForDedupSorted(item.name);
    const existing = list.items.find((it) => normalizeForDedupSorted(it.name) === key);
    if (existing) return false;
    const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const payload = createItemPayload(
      itemId,
      item.name,
      item.categoryId,
      item.qty,
      ITEM_STATUS.PENDING,
      item.price,
    );
    if (!payload) return false;
    try {
      await writeThrough(
        `salas/${listId}/items/${itemId}`,
        'setDoc',
        payload as unknown as WritePayload,
        () => { if (!db) throw new Error('Firestore not initialized'); return setDoc(doc(db, 'salas', listId, 'items', itemId), payload); },
        { priority: 'critical', deduplicationKey: `item:${itemId}` },
      );
      return true;
    } catch {
      return false;
    }
  }, [list.sharedListId, list.items]);

  const handleAddAllRecurring = useCallback(async (items: SuggestedItem[]) => {
    const listId = list.sharedListId;
    if (!listId) return;
    let count = 0;
    for (const item of items) {
      const added = await handleAddRecurringItem(item);
      if (added) count++;
    }
    touchRoom(listId);
    if (count > 0) {
      showToast(`${count} ${count === 1 ? "item adicionado" : "itens adicionados"}`, "success", 3000);
    }
  }, [handleAddRecurringItem, showToast, list.sharedListId]);

  // Semantic write-back: quando o dicionário é atualizado, aplica enrichment aos itens
  useEffect(() => {
    const listId = sharedListIdRef.current;
    if (!listId) return;
    const unsub = onDictionaryUpdate((entry) => {
      const fp = entry.canonicalFingerprint;
      const currentItems = itemsRef.current;
      for (const item of currentItems) {
        const itemFp = generateFingerprintString(item.name);
        if (itemFp === fp) {
          enrichItemFromDictionary(item, entry, listId).then((res) => {
            if (res.applied) {
              /* enrichment applied silently */
            }
          });
        }
      }
    });
    return unsub;
  }, []);

  const handleBulkImportItem = useCallback(async (item: ParsedItem): Promise<void> => {
    const listId = sharedListIdRef.current;
    if (!listId || importLockRef.current) return;
    importLockRef.current = true;
    try {
      const validation = validateFinancialItem(item.price, item.qty);
      if (!validation.valid) {
        console.warn(`[handleBulkImportItem] Rejeitado: ${validation.error}`, item);
        return;
      }

      let finalPrice = validation.price;
      let finalQty = validation.qty;
      let totalPrice: number | null = item.totalPrice ?? null;

      if (totalPrice === null && item.rawPrices && item.rawPrices.length > 0) {
        const inferred = inferFinancialValues({
          name: item.name,
          qty: validation.qty,
          rawPrices: item.rawPrices,
          price: validation.price ?? undefined,
        });
        finalPrice = inferred.unitPrice ?? finalPrice;
        finalQty = inferred.quantity;
        totalPrice = inferred.totalPrice;
      }

      const key = normalizeForDedupSorted(item.name);
      const existing = itemsRef.current.find((it) => normalizeForDedupSorted(it.name) === key);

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

      if (existing) {
        const causal = createCausalPatch(existing, 'bulk_import', { qty: existing.qty + finalQty, price: finalPrice ?? null });
        const reconciled = reconcileCausalPatch(existing, causal);
        if ('discarded' in reconciled) {
          console.warn(`[handleBulkImportItem] Merge descartado para "${item.name}": ${reconciled.reason}`);
          return;
        }
        const markerData: WritePayload = {
          ...reconciled.writePayload,
          qty: markIncrement(finalQty) as unknown as number,
          status: 'pending',
        };
        if (markerData.authorityVersion !== undefined) {
          markerData.authorityVersion = causal.authorityVersion;
        }
        markerData.originId = causal.originId;

        const result = await writeThrough(
          `salas/${listId}/items/${existing.id}`,
          'updateDoc',
          markerData,
          () => {
            const directUpdate: WritePayload = {
              qty: increment(finalQty) as unknown as number,
              price: reconciled.writePayload.price as number | null ?? null,
              totalPrice: reconciled.writePayload.totalPrice as number | null ?? null,
              status: 'pending',
              authorityVersion: causal.authorityVersion,
              originId: causal.originId,
              updatedAt: serverTimestamp(),
            };
            if (!db) throw new Error('Firestore not initialized');
            return updateDoc(doc(db, 'salas', listId, 'items', existing.id), directUpdate as DocumentData);
          },
          { priority: 'critical', deduplicationKey: `merge:${existing.id}`, shouldQueueOnError: (err) => !String(err).includes('not found') },
        );
        if (result.kind === 'error' && !String(result.error).includes('not found')) {
          console.warn(`[handleBulkImportItem] Erro ao atualizar "${item.name}"`, result.error);
        }
      } else {
        const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        const fin = reconcile(
          { qty: 1, price: null, totalPrice: null },
          { qty: finalQty, price: finalPrice ?? null },
        );
        const markerPayload: WritePayload = {
          id: itemId, name: item.name, categoryId: item.categoryId,
          qty: finalQty, price: finalPrice,
          status: 'pending', createdAt: markTimestamp(),
        };
        if (fin.totalPrice !== null) markerPayload.totalPrice = fin.totalPrice;
        if (item.rawName) markerPayload.rawName = item.rawName;

        const result = await writeThrough(
          `salas/${listId}/items/${itemId}`,
          'setDoc',
          markerPayload,
          () => {
            const directPayload: WritePayload = {
              id: itemId, name: item.name, categoryId: item.categoryId,
              qty: finalQty, price: finalPrice,
              status: 'pending', createdAt: serverTimestamp(),
            };
            if (fin.totalPrice !== null) directPayload.totalPrice = fin.totalPrice;
            if (item.rawName) directPayload.rawName = item.rawName;
            if (!db) throw new Error('Firestore not initialized');
            return setDoc(doc(db, 'salas', listId, 'items', itemId), directPayload as DocumentData);
          },
          { priority: 'critical', deduplicationKey: `item:${itemId}` },
        );
        if (result.kind === 'error' && !String(result.error).includes('not found')) {
          console.warn(`[handleBulkImportItem] Erro ao adicionar "${item.name}"`, result.error);
        }
      }
      touchRoom(listId);
    } finally {
      importLockRef.current = false;
    }
  }, []);

  const handleConfirmDelete = async () => {
    const ok = await list.deleteRoom();
    if (ok) {
      list.leaveRoom();
    }
  };

  const handleConfirmLeave = () => {
    list.leaveRoom();
  };

  const handleConfirmClearAll = async () => {
    await list.clearAll();
    setClearAllItemsOpen(false);
  };

  const handleCreateRoom = async () => {
    if (isCreating) return;
    setIsCreating(true);
    try {
      await list.createRoom();
    } catch (err) {
      console.error("[Room] createRoom failed:", err);
      showToast("Erro ao criar lista", "error");
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinRoom = async (code: string) => {
    if (isJoining) return;
    setIsJoining(true);
    try {
      await list.joinRoom(code);
      showToast("Conectado à sala", "success");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao entrar na sala";
      showToast(message, "error");
    } finally {
      setIsJoining(false);
    }
  };

  const handleMultiDetect = useCallback((segments: ItemSegment[]) => {
    setBatchSegments(segments);
  }, []);

  const handleBatchConfirm = useCallback(async (items: ParsedItem[]) => {
    let successCount = 0;
    let errorCount = 0;
    for (const item of items) {
      try {
        await handleBulkImportItem(item);
        successCount++;
      } catch {
        errorCount++;
      }
    }
    if (errorCount > 0) {
      showToast(`${successCount} importado${successCount !== 1 ? 's' : ''}, ${errorCount} falha${errorCount !== 1 ? 's' : ''}`, "warning", 4000);
    }
    setBatchSegments(null);
  }, [handleBulkImportItem, showToast]);

  const handleAddImpulses = useCallback(async (items: ParsedItem[]) => {
    const listId = sharedListIdRef.current;
    if (!listId || isImportingImpulses) return;
    setIsImportingImpulses(true);
    try {
      await addImpulseItems(items, listId);
      setReconcileVersion(v => v + 1);
      // Defer UI update to next frame to avoid jank with large lists
      requestAnimationFrame(() => {
        showToast(`${items.length} ${items.length === 1 ? "item adicionado" : "itens adicionados"} ao histórico`, "success", 3000);
        setImpulseItems(null);
        setIsImportingImpulses(false);
      });
    } catch {
      requestAnimationFrame(() => {
        showToast("Erro ao adicionar itens", "error");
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
      setDuplicateInfo(null);
      const listId = sharedListIdRef.current;
      if (listId) {
        removeNFCeDocument(listId, data.accessKey);
      }
      handleQRScan(data);
    }
  }, [handleQRScan]);

  const handleDuplicateCancel = useCallback(() => {
    setDuplicateDialogOpen(false);
    pendingNFCeDataRef.current = null;
    setDuplicateInfo(null);
    showToast("Importação cancelada", "info", 2000);
  }, [showToast]);

  const handleDuplicateUpdateMetadata = useCallback(() => {
    setDuplicateDialogOpen(false);
    pendingNFCeDataRef.current = null;
    setDuplicateInfo(null);
    showToast("Metadados atualizados", "success", 2000);
  }, [showToast]);

  if (list.isInitializing) {
    return (
      <>
        <DisplayNameModal
          open={!list.displayName}
          onConfirm={list.setDisplayName}
        />
        <div className="min-h-screen flex items-center justify-center bg-background">
          <div className="animate-pulse text-muted-foreground">Carregando...</div>
        </div>
        <SessionEndedModal />
      </>
    );
  }

  if (!list.sharedListId) {
    return (
      <>
        <DisplayNameModal
          open={!list.displayName}
          onConfirm={list.setDisplayName}
        />
        <OnboardingView
          onCreate={handleCreateRoom}
          onJoin={handleJoinRoom}
          isCreating={isCreating}
          isJoining={isJoining}
          canCreate={Boolean(list.displayName)}
        />
        <SessionEndedModal />
      </>
    );
  }

  return (
    <div className={styles.app}>
      {nfcProcessing !== "idle" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 rounded-xl bg-card p-8 shadow-2xl border border-border">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-muted border-t-primary" />
            <div className="text-center space-y-1">
              <p className="text-sm font-medium text-foreground">
                {nfcProcessing === "fetch" && "Lendo dados da NFC-e..."}
                {nfcProcessing === "parse" && "Processando itens..."}
                {nfcProcessing === "render" && "Finalizando lista..."}
              </p>
              <p className="text-xs text-muted-foreground">
                Aguarde, nao feche esta tela
              </p>
            </div>
          </div>
        </div>
      )}

      <DisplayNameModal
        open={!list.displayName}
        onConfirm={list.setDisplayName}
      />

      <AppSidebar
        open={state.sidebar.open}
        onOpenChange={state.sidebar.setOpen}
        current={state.views.current}
        onNavigate={state.views.set}
        onExportPDF={handlers.handleExportPDF}
        listId={list.sharedListId ?? undefined}
        onCopyCode={handlers.handleCopyCode}
        onDeleteList={() => setDeleteDialogOpen(true)}
        onLeaveList={() => setLeaveDialogOpen(true)}
        isOwner={list.isOwner}
        ownerName={list.roomOwnerName}
        onResetItems={() => state.modals.reset.setOpen(true)}
        onClearAllItems={() => setClearAllItemsOpen(true)}
        onMarkAllBought={() => list.markAllBought()}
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
            <AlertDialogCancel disabled={list.isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={list.isDeleting}
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {list.isDeleting ? "Excluindo..." : "Excluir para todos"}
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
        <ShoppingAppListView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onAddCategory={() => state.modals.newCategory.setOpen(true)}
          onAdd={handlers.handleAdd}
          onRequestReset={() => state.modals.reset.setOpen(true)}
          onRequestClearAll={() => setClearAllItemsOpen(true)}
          onRequestRemove={(item) => state.modals.removeItem.setItem(item)}
          itemHandlers={handlers.itemHandlers}
          onAddItem={handleBulkImportItem}
          onMultiDetect={handleMultiDetect}
          onFinalizeClick={() => state.views.set('finalize')}
          onReportClick={() => state.views.set('report')}
          onHistoryClick={() => state.views.set('year')}
          onExportPDF={handlers.handleExportPDF}
          onQRScan={handleOpenScanner}
          hasRecurring={hasHistory}
          recurringCount={recurringItems.suggestedItems.length}
          onShowRecurring={() => { recurringItems.activate(); state.modals.recurring.setOpen(true); }}
          nfcTotalValue={nfcTotalValue}
          reconcileVersion={reconcileVersion}
        />
      )}

      {state.views.isReport && (
        <ShoppingAppReportView list={list} onMenuClick={() => state.sidebar.setOpen(true)} onCartClick={() => state.views.set('list')} />
      )}

      {state.views.isFinalize && (
        <ShoppingAppFinalizeView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          onFinalizeMonth={() => handlers.handleFinalizeMonth(
            (record) => state.modals.overwriteMonth.setRecord(record),
            (data) => state.modals.clearAfterFinalize.setData(data),
          )}
          onRemoveRecord={handlers.handleRemoveHistoryRecord}
        />
      )}

      {state.views.isYear && (
        <ShoppingAppYearView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          yearSelected={state.filters.yearSelected}
          onYearChange={state.filters.setYearSelected}
        />
      )}

      {state.views.isSettings && (
        <ShoppingAppSettingsView
          list={list}
          onMenuClick={() => state.sidebar.setOpen(true)}
          onCartClick={() => state.views.set('list')}
          onResetCustomCategories={handlers.handleResetCustomCategories}
          onExportPDF={handlers.handleExportPDF}
          onRemoveCategory={handlers.handleRemoveCategory}
        />
      )}

      <ShoppingAppModals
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
        removeItemOpen={state.modals.removeItem.open}
        removeItem={state.modals.removeItem.item}
        onRemoveItemClose={() => state.modals.removeItem.setItem(null)}
        onRemoveItemConfirm={() => { handlers.handleConfirmRemove(state.modals.removeItem.item); state.modals.removeItem.setItem(null); }}
        monthChanged={list.monthChanged}
        onMonthChangeClose={(clear) => list.acknowledgeMonthChange(clear)}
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
      <SessionEndedModal />
      <LazyModalBoundary name="NFCeScannerModal">
        <Suspense fallback={null}>
          <NFCeScannerModal
            open={scannerOpen}
            onOpenChange={setScannerOpen}
            onScan={handleQRScan}
          />
        </Suspense>
      </LazyModalBoundary>
      <BatchPreviewModal
        open={batchSegments !== null}
        onOpenChange={(open) => { if (!open) handleBatchCancel(); }}
        items={batchSegments ?? []}
        onConfirm={handleBatchConfirm}
        onCancel={handleBatchCancel}
      />
      <LazyModalBoundary name="ImpulseItemsModal">
        <Suspense fallback={null}>
          <ImpulseItemsModal
            open={impulseItems !== null}
            onOpenChange={(open) => { if (!open && !isImportingImpulses) setImpulseItems(null); }}
            items={impulseItems ?? []}
            onAddToHistory={handleAddImpulses}
            onDiscard={handleDiscardImpulses}
          />
        </Suspense>
      </LazyModalBoundary>
      <RecurringItemsModal
        open={state.modals.recurring.open}
        onOpenChange={(open) => state.modals.recurring.setOpen(open)}
        items={recurringItems.suggestedItems}
        isLoading={recurringItems.isLoading}
        listItems={list.items}
        onAddItem={handleAddRecurringItem}
        onAddAll={handleAddAllRecurring}
        sharedListId={list.sharedListId}
      />
    </div>
  );
}
