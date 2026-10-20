export const obterChaveDoMesAtual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const formatarMes = (key = obterChaveDoMesAtual()) => {
  const [y, m] = key.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};

/** True se a chave YYYY-MM é maior que o mês corrente. */
export const ehMesFuturo = (key: string): boolean => {
  return key > obterChaveDoMesAtual();
};
