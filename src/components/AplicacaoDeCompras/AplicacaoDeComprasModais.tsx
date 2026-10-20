import React from 'react';
import Modal from '../Modal/Modal';
import { formatarMes } from '@/utilitarios/formatacao/mes';
import type { RegistroDoHistorico, Item } from '@/tipos';

interface PropsDaAplicacaoDeComprasModais {
  // Redefinir (desmarcar tudo)
  resetOpen: boolean;
  onResetClose: () => void;
  onResetConfirm: () => void;

  // Limpar todos os itens (acao destrutiva)
  clearAllItemsOpen: boolean;
  onClearAllItemsClose: () => void;
  onClearAllItemsConfirm: () => void;

  // Nova categoria
  newCatOpen: boolean;
  newCatName: string;
  onNewCatClose: () => void;
  onNewCatNameChange: (name: string) => void;
  onNewCatConfirm: () => void;

  // Remover o item
  removeItemOpen: boolean;
  removerItem: Item | null;
  onRemoveItemClose: () => void;
  onRemoveItemConfirm: () => void;

  // Month Changed
  mesAlterado: boolean;
  onMonthChangeClose: (clear: boolean) => void;

  // Overwrite Month
  overwriteOpen: boolean;
  overwriteRecord: RegistroDoHistorico | null;
  onOverwriteClose: () => void;
  onOverwriteConfirm: () => void;

  // Limpar depois de finalizar
  clearAfterFinalizeOpen: boolean;
  clearAfterFinalizeMonth: string | null;
  onClearAfterFinalizeClose: () => void;
  onClearAfterFinalizeConfirm: () => void;
}

/**
 * Componente que encapsula TODOS os modais do AplicacaoDeCompras.
 * Responsabilidade única: renderizar e gerenciar modals.
 * 
 * Remove 200+ linhas de JSX de modal do AplicacaoDeCompras principal.
 */
export function AplicacaoDeComprasModais({
  resetOpen,
  onResetClose,
  onResetConfirm,

  newCatOpen,
  newCatName,
  onNewCatClose,
  onNewCatNameChange,
  onNewCatConfirm,

  removeItemOpen,
  removerItem,
  onRemoveItemClose,
  onRemoveItemConfirm,

  mesAlterado,
  onMonthChangeClose,

  overwriteOpen,
  overwriteRecord,
  onOverwriteClose,
  onOverwriteConfirm,

  clearAfterFinalizeOpen,
  onClearAfterFinalizeClose,
  onClearAfterFinalizeConfirm,

  clearAllItemsOpen,
  onClearAllItemsClose,
  onClearAllItemsConfirm,
}: PropsDaAplicacaoDeComprasModais) {
  return (
    <>
      {/* Modal — Desmarcar todos os itens */}
      <Modal
        open={resetOpen}
        onClose={onResetClose}
        icon="🗑️"
        title="Desmarcar todos os itens?"
        actions={
          <>
            <Modal.Button variant="cancel" onClick={onResetClose}>
              Cancelar
            </Modal.Button>
            <Modal.Button variant="destructive" onClick={onResetConfirm}>
              Desmarcar tudo
            </Modal.Button>
          </>
        }
      >
        Todos os itens comprados ou em "Pausar" voltarão ao estado pendente. Os itens não serão excluídos.
      </Modal>

      {/* Modal — Excluir todos os itens */}
      <Modal
        open={clearAllItemsOpen}
        onClose={onClearAllItemsClose}
        icon="🗑️"
        title="Excluir todos os itens?"
        actions={
          <>
            <Modal.Button variant="cancel" onClick={onClearAllItemsClose}>
              Cancelar
            </Modal.Button>
            <Modal.Button variant="destructive" onClick={onClearAllItemsConfirm}>
              Sim, excluir tudo
            </Modal.Button>
          </>
        }
      >
        Todos os itens serão <strong>removidos permanentemente</strong>. A lista ficará vazia, mas a sala, o histórico mensal e as configurações serão mantidos. Esta ação não pode ser desfeita.
      </Modal>

      {/* Modal — Virada de mês */}
      <Modal
        open={mesAlterado}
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
        Estamos em <strong>{formatarMes()}</strong>. Quer remover os itens já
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
        A quantidade de <strong>{removerItem?.name}</strong> já está em 1.
        Deseja remover este item da lista?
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
