import { STATUS_DO_ITEM } from "./categorias";
import type { StatusDoItem } from "@/tipos";

/** Rótulo PT-BR de cada status congelado no histórico. */
export const ROTULO_DO_STATUS: Record<StatusDoItem, string> = {
  [STATUS_DO_ITEM.COMPRADO]: "Comprado",
  [STATUS_DO_ITEM.PENDENTE]: "Pendente",
  [STATUS_DO_ITEM.IGNORADO]: "Ignorado",
};
