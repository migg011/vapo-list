import { registrarDegradacao } from "./registroDeDegradacao";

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
    } catch (erro) {
      // Valor corrompido ou armazenamento indisponível: o padrão é a resposta.
      registrarDegradacao({
        modulo: "Armazenamento",
        mensagem: `Falha ao ler "${chave}" do armazenamento local; o valor padrão foi usado.`,
        causa: erro,
        chave: `leitura:${chave}`,
      });
      return padrao;
    }
  },
  set<T>(chave: string, valor: T): void {
    try {
      localStorage.setItem(chave, JSON.stringify(valor));
    } catch (erro) {
      registrarDegradacao({
        modulo: "Armazenamento",
        mensagem: `Falha ao gravar "${chave}" no armazenamento local (cota estourada ou modo privado).`,
        causa: erro,
        chave: `gravacao:${chave}`,
      });
    }
  },
  remove(chave: string): void {
    try {
      localStorage.removeItem(chave);
    } catch (erro) {
      registrarDegradacao({
        modulo: "Armazenamento",
        mensagem: `Falha ao remover "${chave}" do armazenamento local.`,
        causa: erro,
        chave: `remocao:${chave}`,
      });
    }
  },
};
