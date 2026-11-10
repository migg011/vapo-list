/** Chave YYYY-MM de uma data — o mesmo formato do id do documento do histórico. */
export const obterChaveDoMes = (data: Date) => {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
};

export const obterChaveDoMesAtual = () => obterChaveDoMes(new Date());

export function obterMesesParaFechamento(agora: Date = new Date()): string[] {
  return Array.from({ length: 4 }, (_, atraso) =>
    obterChaveDoMes(new Date(agora.getFullYear(), agora.getMonth() - atraso, 1)),
  );
}

export const formatarMes = (key = obterChaveDoMesAtual()) => {
  const [y, m] = key.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};

/** True se a chave YYYY-MM é maior que o mês corrente. */
export const ehMesFuturo = (key: string): boolean => {
  return key > obterChaveDoMesAtual();
};
