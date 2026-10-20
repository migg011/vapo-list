export function normalizarParaDeduplicar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizarOrdenadoParaDeduplicar(texto: string): string {
  return normalizarParaDeduplicar(texto).split(" ").sort().join(" ");
}
