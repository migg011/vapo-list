export function normalizeForDedup(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeForDedupSorted(s: string): string {
  return normalizeForDedup(s).split(" ").sort().join(" ");
}
