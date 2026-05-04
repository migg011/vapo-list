import { useEffect, useState } from "react";
import Header from "../Header/Header";
import SecondaryHeader from "../Header/SecondaryHeader";
import AddForm from "../AddForm/AddForm";
import CategorySection from "../CategorySection/CategorySection";
import BottomBar from "../BottomBar/BottomBar";
import EmptyState from "../EmptyState/EmptyState";
import Modal from "../Modal/Modal";
import { Skeleton } from "@/components/ui/skeleton";
import Toast from "../Toast/Toast";
import AppSidebar, { type SidebarView } from "../AppSidebar/AppSidebar";
import FinancialReport from "../FinancialReport/FinancialReport";
import SettingsPanel from "../SettingsPanel/SettingsPanel";
import HistoryView from "../HistoryView/HistoryView";
import FinalizeMonthView from "../FinalizeMonthView/FinalizeMonthView";
import YearSummaryView from "../YearSummary/YearSummary";
import RoomManager from "../RoomManager/RoomManager";
import { useShoppingList } from "../../hooks/useShoppingList";
import { useFeedbackToast } from "../../hooks/useFeedbackToast";
import { formatMonth } from "../../utils/formatting/dateUtils";
import { exportShoppingListPDF } from "../../services/ExportService";
import type { Item, HistoryRecord } from "../../types";
import styles from "./ShoppingApp.module.css";

export default function ShoppingApp() {
  const { toast, showToast } = useFeedbackToast();

  const list = useShoppingList({
    onError: (error: string) => {
      showToast(error, "error");
    },
    onSuccess: (message: string) => {
      showToast(message);
    },
  });

  const [resetOpen, setResetOpen] = useState(false);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [removeTarget, setRemoveTarget] = useState<Item | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState<SidebarView>("list");
  const [confirmLoadBase, setConfirmLoadBase] = useState(false);
  const [overwriteTarget, setOverwriteTarget] = useState<HistoryRecord | null>(
    null,
  );
  const [yearSelected, setYearSelected] = useState<number>(
    new Date().getFullYear(),
  );
  const [confirmClearAfterFinalize, setConfirmClearAfterFinalize] = useState<{
    monthName: string;
  } | null>(null);
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);

  useEffect(() => {
    // Mostrar modal de migração se houver dados locais para migrar
    if (list.hasMigrationData && !list.isInitializing) {
      setMigrationModalOpen(true);
    }
  }, [list.hasMigrationData, list.isInitializing]);

  const handleCopyCode = async () => {
    if (!list.sharedListId) return;
    try {
      await navigator.clipboard.writeText(list.sharedListId);
      showToast(`Código ${list.sharedListId} copiado`);
    } catch {
      showToast("Não foi possível copiar");
    }
  };

  const handleLeaveList = () => {
    list.leaveRoom();
    setView("list"); // Resetar view para 'list'
    // Nota: A UI vai renderizar RoomManager automaticamente pois sharedListId será null
  };

  if (list.isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  if (!list.sharedListId) {
    return <RoomManager onJoined={() => window.location.reload()} />;
  }

  const handlers = {
    onToggleBought: list.toggleBought,
    onToggleSkip: list.toggleSkip,
    onUpdateQty: list.updateQty,
    onRemove: list.removeItem,
    onRequestRemove: (item: Item) => setRemoveTarget(item),
    onChangeCategory: list.setItemCategory,
    onUpdatePrice: list.updatePrice,
  };

  const handleAdd = (name: string, fallback: string) => {
    const r = list.addItem(name, fallback);
    if (r.kind === "error") return r;

    if (r.kind === "merged") {
      showToast(`Quantidade de "${r.item.name}" atualizada (${r.item.qty})`);
    } else if (r.kind === "added") {
      const cat = list.categories.find((c) => c.id === r.categoryId);
      const catName = cat?.name ?? r.categoryId;
      showToast(
        r.autoDetected
          ? `Adicionado em "${catName}" (auto)`
          : `Adicionado em "${catName}"`,
      );
    }
    return r;
  };

  const handleConfirmReset = () => {
    list.resetAll();
    setResetOpen(false);
    showToast("Lista zerada");
  };

  const handleCreateCategory = () => {
    const id = list.addCategory(newCatName);
    if (id) {
      setNewCatName("");
      setNewCatOpen(false);
      showToast("Categoria criada");
    }
  };

  const handleConfirmRemove = () => {
    if (removeTarget) {
      list.removeItem(removeTarget.id);
      showToast(`"${removeTarget.name}" removido`);
    }
    setRemoveTarget(null);
  };

  const handleExportPDF = () => {
    if (list.items.length === 0) {
      showToast("Adicione itens antes de exportar");
      return;
    }
    try {
      exportShoppingListPDF(list.items, list.categories);
      showToast("PDF gerado com sucesso");
    } catch {
      showToast("Erro ao gerar PDF");
    }
  };

  const handleSaveAsBase = () => {
    const n = list.saveAsBase();
    showToast(`Lista base salva (${n} ${n === 1 ? "item" : "itens"})`);
  };

  const handleLoadFromBaseConfirmed = () => {
    const n = list.loadFromBase();
    setConfirmLoadBase(false);
    showToast(
      `${n} ${n === 1 ? "item carregado" : "itens carregados"} da base`,
    );
  };

  const handleFinalizeMonth = () => {
    const r = list.finalizeCurrentMonth();
    if (r.kind === "future")
      showToast("Não é possível finalizar um mês futuro");
    else if (r.kind === "empty")
      showToast("Adicione itens antes de finalizar o mês");
    else if (r.kind === "exists") setOverwriteTarget(r.record);
    else if (r.kind === "saved") {
      showToast(`Mês ${r.record.monthName} registrado no histórico`);
      setConfirmClearAfterFinalize({ monthName: r.record.monthName });
    } else if (r.kind === "overwritten") {
      showToast(`Mês ${r.record.monthName} sobrescrito`);
      setConfirmClearAfterFinalize({ monthName: r.record.monthName });
    }
  };

  const handleConfirmOverwrite = () => {
    const r = list.finalizeCurrentMonth({ force: true });
    setOverwriteTarget(null);
    if (r.kind === "overwritten")
      showToast(`Mês ${r.record.monthName} sobrescrito`);
  };

  const handleConfirmClearAfterFinalize = () => {
    list.clearAll();
    setConfirmClearAfterFinalize(null);
    showToast("Lista limpa. Pronto para começar o novo mês!");
  };

  const yearSummary = list.getYearSummary(yearSelected);
  const availableYears = Array.from(
    new Set(list.history.map((h) => Number(h.id.slice(0, 4)))),
  ).sort((a, b) => b - a);
  const yearsForSelect =
    availableYears.length > 0 ? availableYears : [yearSelected];

  return (
    <div className={styles.app}>
      <AppSidebar
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
        current={view}
        onNavigate={setView}
        onExportPDF={handleExportPDF}
        listId={list.sharedListId ?? undefined}
        onCopyCode={handleCopyCode}
        onLeaveList={handleLeaveList}
      />

      {/* Modal — Migração de dados locais */}
      <Modal
        open={migrationModalOpen}
        onClose={() => {}}
        icon="☁️"
        title="Migrar dados locais para a nuvem?"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={() => {
                list.skipMigration();
                setMigrationModalOpen(false);
              }}
            >
              Manter local apenas
            </Modal.Button>
            <Modal.Button
              variant="confirm"
              onClick={async () => {
                setMigrationModalOpen(false);
                try {
                  await list.migrateLocalData();
                  showToast("Dados migrados para a nuvem");
                } catch {
                  showToast("Erro na migração");
                }
              }}
            >
              Migrar agora
            </Modal.Button>
          </>
        }
      >
        Encontramos {list.migrationData?.items?.length ?? 0} itens e{" "}
        {list.migrationData?.baseList?.length ?? 0} itens da lista base
        armazenados localmente. Deseja migrá-los para a sala compartilhada{" "}
        <strong>{list.sharedListId}</strong> na nuvem?
      </Modal>

      {view === "list" && (
        <>
          <Header
            stats={list.stats}
            onMenuClick={() => setSidebarOpen(true)}
            list={list}
          />

          <AddForm
            categories={list.categories}
            onAdd={handleAdd}
            onAddCategory={() => setNewCatOpen(true)}
          />

          <main className={styles.main}>
            {list.isLoading ? (
              <div className="space-y-4">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} height={16} className="w-full" />
                ))}
              </div>
            ) : (
              <>
                {list.itemsByCategory.length === 0 ? (
                  <EmptyState />
                ) : (
                  list.itemsByCategory.map(({ category, items }) => (
                    <CategorySection
                      key={category.id}
                      category={category}
                      items={items}
                      categories={list.categories}
                      handlers={handlers}
                      highlightedId={list.highlightedId}
                    />
                  ))
                )}
              </>
            )}
          </main>

          <BottomBar onReset={() => setResetOpen(true)} />
        </>
      )}

      {view === "report" && (
        <>
          <SecondaryHeader
            title="Relatório Financeiro"
            onBack={() => setView("list")}
            onMenuClick={() => setSidebarOpen(true)}
          />
          <FinancialReport
            stats={list.stats}
            categoryReports={list.categoryReports}
          />
        </>
      )}

      {view === "finalize" && (
        <>
          <SecondaryHeader
            title="Finalizar Mês"
            onBack={() => setView("list")}
            onMenuClick={() => setSidebarOpen(true)}
          />
          <FinalizeMonthView
            history={list.history}
            onFinalizeCurrentMonth={handleFinalizeMonth}
            onRemoveRecord={(id) => {
              list.removeHistoryRecord(id);
              showToast("Registro removido");
            }}
          />
        </>
      )}

      {view === "history" && (
        <>
          <SecondaryHeader
            title="Histórico"
            onBack={() => setView("list")}
            onMenuClick={() => setSidebarOpen(true)}
          />
          <HistoryView
            history={list.history}
            onRemoveRecord={(id) => {
              list.removeHistoryRecord(id);
              showToast("Registro removido");
            }}
          />
        </>
      )}

      {view === "year" && (
        <>
          <SecondaryHeader
            title="Resumo Anual"
            onBack={() => setView("list")}
            onMenuClick={() => setSidebarOpen(true)}
          />
          <YearSummaryView
            summary={yearSummary}
            availableYears={yearsForSelect}
            onChangeYear={setYearSelected}
          />
        </>
      )}

      {view === "settings" && (
        <>
          <SecondaryHeader
            title="Configurações"
            onBack={() => setView("list")}
            onMenuClick={() => setSidebarOpen(true)}
          />
          <SettingsPanel
            baseListCount={list.baseList.length}
            itemsCount={list.items.length}
            onSaveAsBase={handleSaveAsBase}
            onLoadFromBase={() => setConfirmLoadBase(true)}
            onClearBase={() => {
              list.clearBase();
              showToast("Lista base limpa");
            }}
            onResetPreferences={() => {
              list.resetCustomCategories();
              showToast("Categorias aprendidas resetadas");
            }}
            onExportPDF={handleExportPDF}
            categories={list.categories.filter(
              (c) =>
                ![
                  "frutas",
                  "verduras",
                  "carnes",
                  "bebidas",
                  "limpeza",
                  "higiene",
                  "outros",
                ].includes(c.id),
            )}
            onRemoveCategory={(id) => {
              list.removeCategory(id);
              showToast("Categoria removida");
            }}
          />
        </>
      )}

      {/* Modal — Zerar lista */}
      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        icon="🗑️"
        title="Zerar a lista?"
        actions={
          <>
            <Modal.Button variant="cancel" onClick={() => setResetOpen(false)}>
              Cancelar
            </Modal.Button>
            <Modal.Button variant="destructive" onClick={handleConfirmReset}>
              Zerar tudo
            </Modal.Button>
          </>
        }
      >
        Todos os itens serão desmarcados e os itens em "Pular" voltarão ao
        estado normal. Os itens não serão excluídos.
      </Modal>

      {/* Modal — Virada de mês */}
      <Modal
        open={list.monthChanged}
        onClose={() => list.acknowledgeMonthChange(false)}
        icon="📅"
        title="Novo mês detectado!"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={() => list.acknowledgeMonthChange(false)}
            >
              Não, manter
            </Modal.Button>
            <Modal.Button
              variant="confirm"
              onClick={() => list.acknowledgeMonthChange(true)}
            >
              Sim, limpar
            </Modal.Button>
          </>
        }
      >
        Estamos em <strong>{formatMonth()}</strong>. Quer remover os itens já
        comprados para começar o mês fresco?
      </Modal>

      {/* Modal — Nova categoria */}
      <Modal
        open={newCatOpen}
        onClose={() => setNewCatOpen(false)}
        icon="🏷️"
        title="Nova categoria"
        actions={
          <>
            <Modal.Button variant="cancel" onClick={() => setNewCatOpen(false)}>
              Cancelar
            </Modal.Button>
            <Modal.Button variant="confirm" onClick={handleCreateCategory}>
              Criar
            </Modal.Button>
          </>
        }
      >
        <Modal.Input
          autoFocus
          placeholder="Ex: Padaria, Pet, Farmácia…"
          value={newCatName}
          onChange={(e) => setNewCatName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleCreateCategory()}
        />
      </Modal>

      {/* Modal — Confirmar remoção */}
      <Modal
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        icon="❓"
        title="Remover item?"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={() => setRemoveTarget(null)}
            >
              Cancelar
            </Modal.Button>
            <Modal.Button variant="destructive" onClick={handleConfirmRemove}>
              Remover
            </Modal.Button>
          </>
        }
      >
        A quantidade de <strong>{removeTarget?.name}</strong> já está em 1.
        Deseja remover este item da lista?
      </Modal>

      {/* Modal — Carregar da base */}
      <Modal
        open={confirmLoadBase}
        onClose={() => setConfirmLoadBase(false)}
        icon="📥"
        title="Carregar lista base?"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={() => setConfirmLoadBase(false)}
            >
              Cancelar
            </Modal.Button>
            <Modal.Button
              variant="confirm"
              onClick={handleLoadFromBaseConfirmed}
            >
              Carregar
            </Modal.Button>
          </>
        }
      >
        Sua lista atual será <strong>substituída</strong> pelos{" "}
        {list.baseList.length} {list.baseList.length === 1 ? "item" : "itens"}{" "}
        salvos na base. Deseja continuar?
      </Modal>

      {/* Modal — Sobrescrever mês existente */}
      <Modal
        open={Boolean(overwriteTarget)}
        onClose={() => setOverwriteTarget(null)}
        icon="⚠️"
        title="Mês já registrado"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={() => setOverwriteTarget(null)}
            >
              Cancelar
            </Modal.Button>
            <Modal.Button variant="confirm" onClick={handleConfirmOverwrite}>
              Sobrescrever
            </Modal.Button>
          </>
        }
      >
        Já existe um registro para{" "}
        <strong className="capitalize">{overwriteTarget?.monthName}</strong> no
        histórico. Deseja sobrescrever os dados com a lista atual?
      </Modal>

      {/* Modal — Limpar lista após finalizar mês */}
      <Modal
        open={Boolean(confirmClearAfterFinalize)}
        onClose={() => setConfirmClearAfterFinalize(null)}
        icon="✨"
        title="Mês finalizado com sucesso!"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={() => setConfirmClearAfterFinalize(null)}
            >
              Não, manter
            </Modal.Button>
            <Modal.Button
              variant="confirm"
              onClick={handleConfirmClearAfterFinalize}
            >
              Sim, limpar
            </Modal.Button>
          </>
        }
      >
        Deseja limpar a lista atual para começar o novo mês?
      </Modal>

      <Toast message={toast} />
    </div>
  );
}
