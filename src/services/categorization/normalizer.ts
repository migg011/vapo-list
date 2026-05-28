import { normalizeForDedup } from "@/lib/textUtils";

export function normalizeName(name: string): string {
  return normalizeForDedup(name);
}

export function tokenize(name: string): string[] {
  return normalizeName(name).split(/\s+/).filter(Boolean);
}

export function normalizeKey(name: string): string {
  return normalizeName(name).replace(/\s+/g, " ");
}
