import { useState } from 'react';
import Header from '../Header/Header';
import AddForm from '../AddForm/AddForm';
import CategorySection from '../CategorySection/CategorySection';
import BottomBar from '../BottomBar/BottomBar';
import EmptyState from '../EmptyState/EmptyState';
import Modal from '../Modal/Modal';
import Toast from '../Toast/Toast';
import { useShoppingList } from '../../hooks/useShoppingList';
import { useToast } from '../../hooks/useToast';
import { formatMonth } from '../../utils/dateUtils';
import styles from './ShoppingApp.module.css';

export default function ShoppingApp() {
  const list = useShoppingList();
  const { toast, showToast } = useToast();

  const [resetOpen, setResetOpen] = useState(false);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [removeTarget, setRemoveTarget] = useState(null);

  const handlers = {
    onToggleBought: list.toggleBought,
    onToggleSkip: list.toggleSkip,
    onUpdateQty: list.updateQty,
    onRemove: list.removeItem,
    onRequestRemove: (item) => setRemoveTarget(item),
    onChangeCategory: list.setItemCategory,
    onUpdatePrice: list.updatePrice,
  };

  const handleAdd = (name, fallback) => {
    const r = list.addItem(name, fallback);
    if (!r || r.error) return r;

    const cat = list.categories.find((c) => c.id === r.categoryId);
    const catName = cat?.name ?? r.categoryId;

    if (r.merged) {
      showToast(`Quantidade de "${r.item.name}" atualizada (${r.item.qty})`);
    } else if (r.added) {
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
    showToast('Lista zerada');
  };

  const handleCreateCategory = () => {
    const id = list.addCategory(newCatName);
    if (id) {
      setNewCatName('');
      setNewCatOpen(false);
      showToast('Categoria criada');
    }
  };

  const handleConfirmRemove = () => {
    if (removeTarget) {
      list.removeItem(removeTarget.id);
      showToast(`"${removeTarget.name}" removido`);
    }
    setRemoveTarget(null);
  };

  return (
    <div className={styles.app}>
      <Header stats={list.stats} />

      <AddForm
        categories={list.categories}
        onAdd={handleAdd}
        onAddCategory={() => setNewCatOpen(true)}
      />

      <main className={styles.main}>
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
      </main>

      <BottomBar
        onReset={() => setResetOpen(true)}
        onResetPreferences={() => {
          list.resetCustomCategories();
          showToast('Categorias aprendidas resetadas');
        }}
      />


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
        Todos os itens serão desmarcados e os itens em "Pular" voltarão ao estado normal.
        Os itens não serão excluídos.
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
        Estamos em <strong>{formatMonth()}</strong>. Quer remover os itens já comprados
        para começar o mês fresco?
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
          onKeyDown={(e) => e.key === 'Enter' && handleCreateCategory()}
        />
      </Modal>

      {/* Modal — Confirmar remoção (qty=1 e clica no -) */}
      <Modal
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        icon="❓"
        title="Remover item?"
        actions={
          <>
            <Modal.Button variant="cancel" onClick={() => setRemoveTarget(null)}>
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

      <Toast message={toast} />
    </div>
  );
}
