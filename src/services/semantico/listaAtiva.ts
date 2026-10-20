import type { Item } from "@/tipos";

let activeItems: Item[] = [];

export function definirItensAtivos(items: Item[]): void {
  activeItems = items;
}

export function obterItensAtivos(): Item[] {
  return activeItems;
}
