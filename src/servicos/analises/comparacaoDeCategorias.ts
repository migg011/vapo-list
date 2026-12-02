import type { Item, Categoria } from '@/tipos';
import type { EstimativaDoItem } from './estimativaDaLista';

export interface PropsDaLinhaDeItem {
  item: Item;
  highlighted?: boolean;
  categories: Categoria[];
  estimativaItem?: EstimativaDoItem | null;
  onToggleBought: (id: string) => void;
  onToggleSkip: (id: string) => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onChangeCategory: (id: string, categoryId: string) => void;
  onUpdatePrice: (id: string, price: number | undefined) => void;
  onUpdateName: (id: string, newName: string) => void;
}

export const compararCategorias = (prev: PropsDaLinhaDeItem, next: PropsDaLinhaDeItem): boolean => {
  if (prev.item.id !== next.item.id) return false;
  if (prev.item.name !== next.item.name) return false;
  if (prev.item.qty !== next.item.qty) return false;
  if (prev.item.status !== next.item.status) return false;
  if (prev.item.categoryId !== next.item.categoryId) return false;
  if (prev.item.price !== next.item.price) return false;
  if (prev.item.totalPrice !== next.item.totalPrice) return false;
  if (prev.highlighted !== next.highlighted) return false;
  if (prev.estimativaItem !== next.estimativaItem) return false;

  if (prev.categories.length !== next.categories.length) return false;
  for (let i = 0; i < prev.categories.length; i++) {
    if (prev.categories[i].id !== next.categories[i].id) return false;
    if (prev.categories[i].name !== next.categories[i].name) return false;
  }

  return prev.onToggleBought === next.onToggleBought &&
    prev.onToggleSkip === next.onToggleSkip &&
    prev.onUpdateQty === next.onUpdateQty &&
    prev.onRemove === next.onRemove &&
    prev.onChangeCategory === next.onChangeCategory &&
    prev.onUpdatePrice === next.onUpdatePrice &&
    prev.onUpdateName === next.onUpdateName;
};
