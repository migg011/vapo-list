/**
 * Formata uma data ISO (`AAAA-MM-DD`) no padrão brasileiro (`DD/MM/AAAA`).
 * Fora desse formato, devolve a entrada intacta — a tela não inventa valor.
 */
export function formatarData(dataIso: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  if (!partes) return dataIso;
  return `${partes[3]}/${partes[2]}/${partes[1]}`;
}
