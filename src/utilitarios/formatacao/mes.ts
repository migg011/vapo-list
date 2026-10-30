/** Chave YYYY-MM de uma data — o mesmo formato do id do documento do histórico. */
export const obterChaveDoMes = (data: Date) => {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
};

export const obterChaveDoMesAtual = () => obterChaveDoMes(new Date());

export const formatarMes = (key = obterChaveDoMesAtual()) => {
  const [y, m] = key.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};

/** True se a chave YYYY-MM é maior que o mês corrente. */
export const ehMesFuturo = (key: string): boolean => {
  return key > obterChaveDoMesAtual();
};
