export const getCurrentMonthKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const formatMonth = (key = getCurrentMonthKey()) => {
  const [y, m] = key.split('-');
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};

/** True se a chave YYYY-MM é maior que o mês corrente. */
export const isFutureMonth = (key: string): boolean => {
  return key > getCurrentMonthKey();
};
