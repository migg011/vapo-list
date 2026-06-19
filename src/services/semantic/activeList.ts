import type { Item } from "@/types";

let activeItems: Item[] = [];

export function setActiveItems(items: Item[]): void {
  activeItems = items;
}

export function getActiveItems(): Item[] {
  return activeItems;
}
