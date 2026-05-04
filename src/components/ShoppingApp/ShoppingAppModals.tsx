import React from 'react';
import Modal from '../Modal/Modal';
import { formatMonth } from '@/utils/formatting/dateUtils';
import type { HistoryRecord, Item, BaseItem } from '@/types';

interface ShoppingAppModalsProps {
  // Migration
  migrationOpen: boolean;
  migrationData: { items: Item[]; baseList: BaseItem[] } | undefined;
  sharedListId: string | undefined;
  onMigrateConfirm: () => Promise<void>;
  onMigrateSkip: () => void;

  // Reset
  resetOpen: boolean;
  onResetClose: () => void;
  onResetConfirm: () => void;

  // New Category
  newCatOpen: boolean;
  newCatName: string;
  onNewCatClose: () => void;
  onNewCatNameChange: (name: string) => void;
  onNewCatConfirm: () => void;

  // Remove Item
  removeItemOpen: boolean;
  removeItem: Item | null;
  onRemoveItemClose: () => void;
  onRemoveItemConfirm: () => void;

  // Confirm Load Base
  confirmLoadBaseOpen: boolean;
  baseListLength: number;
  onConfirmLoadBaseClose: () => void;
  onConfirmLoadBaseConfirm: () => void;

  // Month Changed
  monthChanged: boolean;
  onMonthChangeClose: (clear: boolean) => void;

  // Overwrite Month
  overwriteOpen: boolean;
  overwriteRecord: HistoryRecord | null;
  onOverwriteClose: () => void;
  onOverwriteConfirm: () => void;

  // Clear After Finalize
  clearAfterFinalizeOpen: boolean;
  clearAfterFinalizeMonth: string | null;
  onClearAfterFinalizeClose: () => void;
  onClearAfterFinalizeConfirm: () => void;
}

/**
 * Componente que encapsula TODOS os modais do ShoppingApp.
 * Responsabilidade única: renderizar e gerenciar modals.
 * 
 * Remove 200+ linhas de JSX de modal do ShoppingApp principal.
 */
export function ShoppingAppModals({
  migrationOpen,
  migrationData,
  sharedListId,
  onMigrateConfirm,
  onMigrateSkip,

  resetOpen,
  onResetClose,
  onResetConfirm,

  newCatOpen,
  newCatName,
  onNewCatClose,
  onNewCatNameChange,
  onNewCatConfirm,

  removeItemOpen,
  removeItem,
  onRemoveItemClose,
  onRemoveItemConfirm,

  confirmLoadBaseOpen,
  baseListLength,
  onConfirmLoadBaseClose,
  onConfirmLoadBaseConfirm,

  monthChanged,
  onMonthChangeClose,

  overwriteOpen,
  overwriteRecord,
  onOverwriteClose,
  onOverwriteConfirm,

  clearAfterFinalizeOpen,
  clearAfterFinalizeMonth,
  onClearAfterFinalizeClose,
  onClearAfterFinalizeConfirm,
}: ShoppingAppModalsProps) {
  return (
    <>
      {/* Modal — Migração de dados locais */}
      <Modal
        open={migrationOpen}
        onClose={() => {}}
        icon="☁️"
        title="Migrar dados locais para a nuvem?"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={onMigrateSkip}
            >
              Manter local apenas
            </Modal.Button>
            <Modal.Button
              variant="confirm"
              onClick={onMigrateConfirm}
            >
              Migrar agora
            </Modal.Button>
          </>
        }
      >
        Encontramos {migrationData?.items?.length ?? 0} itens e{" "}
        {migrationData?.baseList?.length ?? 0} itens da lista base
        armazenados localmente. Deseja migrá-los para a sala compartilhada{" "}
        <strong>{sharedListId}</strong> na nuvem?
      </Modal>

      {/* Modal — Zerar lista */}
      <Modal
        open={resetOpen}
        onClose={onResetClose}
        icon="🗑️"
        title="Zerar a lista?"
        actions={
          <>
            <Modal.Button variant="cancel" onClick={onResetClose}>
              Cancelar
            </Modal.Button>
            <Modal.Button variant="destructive" onClick={onResetConfirm}>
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
        open={monthChanged}
        onClose={() => onMonthChangeClose(false)}
        icon="📅"
        title="Novo mês detectado!"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={() => onMonthChangeClose(false)}
            >
              Não, manter
            </Modal.Button>
            <Modal.Button
              variant="confirm"
              onClick={() => onMonthChangeClose(true)}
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
        onClose={onNewCatClose}
        icon="🏷️"
        title="Nova categoria"
        actions={
          <>
            <Modal.Button variant="cancel" onClick={onNewCatClose}>
              Cancelar
            </Modal.Button>
            <Modal.Button variant="confirm" onClick={onNewCatConfirm}>
              Criar
            </Modal.Button>
          </>
        }
      >
        <Modal.Input
          autoFocus
          placeholder="Ex: Padaria, Pet, Farmácia…"
          value={newCatName}
          onChange={(e) => onNewCatNameChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onNewCatConfirm()}
        />
      </Modal>

      {/* Modal — Confirmar remoção */}
      <Modal
        open={removeItemOpen}
        onClose={onRemoveItemClose}
        icon="❓"
        title="Remover item?"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={onRemoveItemClose}
            >
              Cancelar
            </Modal.Button>
            <Modal.Button variant="destructive" onClick={onRemoveItemConfirm}>
              Remover
            </Modal.Button>
          </>
        }
      >
        A quantidade de <strong>{removeItem?.name}</strong> já está em 1.
        Deseja remover este item da lista?
      </Modal>

      {/* Modal — Carregar da base */}
      <Modal
        open={confirmLoadBaseOpen}
        onClose={onConfirmLoadBaseClose}
        icon="📥"
        title="Carregar lista base?"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={onConfirmLoadBaseClose}
            >
              Cancelar
            </Modal.Button>
            <Modal.Button
              variant="confirm"
              onClick={onConfirmLoadBaseConfirm}
            >
              Carregar
            </Modal.Button>
          </>
        }
      >
        Sua lista atual será <strong>substituída</strong> pelos{" "}
        {baseListLength} {baseListLength === 1 ? "item" : "itens"}{" "}
        salvos na base. Deseja continuar?
      </Modal>

      {/* Modal — Sobrescrever mês existente */}
      <Modal
        open={overwriteOpen}
        onClose={onOverwriteClose}
        icon="⚠️"
        title="Mês já registrado"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={onOverwriteClose}
            >
              Cancelar
            </Modal.Button>
            <Modal.Button variant="confirm" onClick={onOverwriteConfirm}>
              Sobrescrever
            </Modal.Button>
          </>
        }
      >
        Já existe um registro para{" "}
        <strong className="capitalize">{overwriteRecord?.monthName}</strong> no
        histórico. Deseja sobrescrever os dados com a lista atual?
      </Modal>

      {/* Modal — Limpar lista após finalizar mês */}
      <Modal
        open={clearAfterFinalizeOpen}
        onClose={onClearAfterFinalizeClose}
        icon="✨"
        title="Mês finalizado com sucesso!"
        actions={
          <>
            <Modal.Button
              variant="cancel"
              onClick={onClearAfterFinalizeClose}
            >
              Não, manter
            </Modal.Button>
            <Modal.Button
              variant="confirm"
              onClick={onClearAfterFinalizeConfirm}
            >
              Sim, limpar
            </Modal.Button>
          </>
        }
      >
        Deseja limpar a lista atual para começar o novo mês?
      </Modal>
    </>
  );
}
