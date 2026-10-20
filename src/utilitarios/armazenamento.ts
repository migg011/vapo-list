interface IArmazenamento {
  get<T>(chave: string, padrao: T): T;
  set<T>(chave: string, valor: T): void;
  remove(chave: string): void;
}

export const armazenamento: IArmazenamento = {
  get<T>(chave: string, padrao: T): T {
    try {
      const bruto = localStorage.getItem(chave);
      return bruto ? (JSON.parse(bruto) as T) : padrao;
    } catch {
      return padrao;
    }
  },
  set<T>(chave: string, valor: T): void {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch {
      /* cota estourada ou modo privado */
    }
  },
  remove(chave: string): void {
    try {
      localStorage.removeItem(chave);
    } catch {
      /* nada a fazer */
    }
  },
};
