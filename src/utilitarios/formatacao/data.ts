/**
 * Formata uma data ISO (`AAAA-MM-DD`) no padrão brasileiro (`DD/MM/AAAA`).
 * Fora desse formato, devolve a entrada intacta — a tela não inventa valor.
 */
export function formatarData(dataIso: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  if (!partes) return dataIso;
  return `${partes[3]}/${partes[2]}/${partes[1]}`;
}

/** Data local de hoje como `AAAA-MM-DD`, sem depender do fuso do UTC. */
export function obterDataDeHoje(agora: Date = new Date()): string {
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  const dia = String(agora.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}
