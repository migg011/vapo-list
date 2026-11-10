import { registrarDegradacao } from "./registroDeDegradacao";

interface IArmazenamento {
  get<T>(chave: string, padrao: T): T;
  set<T>(chave: string, valor: T): void;
  remove(chave: string): void;
  /** Texto cru (sem JSON) — chaves legadas gravadas antes desta abstração. */
  lerTexto(chave: string): string | null;
  gravarTexto(chave: string, valor: string): void;
  removerTexto(chave: string): void;
  listarChavesComPrefixo(prefixo: string): string[];
}

export const armazenamento: IArmazenamento = {
  listarChavesComPrefixo(prefixo: string): string[] {
    try {
      const chaves: string[] = [];
      for (let indice = 0; indice < localStorage.length; indice++) {
        const chave = localStorage.key(indice);
        if (chave?.startsWith(prefixo)) chaves.push(chave);
      }
      return chaves;
    } catch (erro) {
      registrarDegradacao({ modulo: "Armazenamento", mensagem: "Falha ao listar dados salvos neste navegador.", causa: erro });
      return [];
    }
  },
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
  lerTexto(chave: string): string | null {
    try {
      return localStorage.getItem(chave);
    } catch (erro) {
      // Modo privado/armazenamento bloqueado: ausência é a resposta.
      registrarDegradacao({
        modulo: "Armazenamento",
        mensagem: `Falha ao ler "${chave}" do armazenamento local; tratado como ausente.`,
        causa: erro,
        chave: `leitura:${chave}`,
      });
      return null;
    }
  },
  gravarTexto(chave: string, valor: string): void {
    try {
      localStorage.setItem(chave, valor);
    } catch (erro) {
      registrarDegradacao({
        modulo: "Armazenamento",
        mensagem: `Falha ao gravar "${chave}" no armazenamento local (cota estourada ou modo privado).`,
        causa: erro,
        chave: `gravacao:${chave}`,
      });
    }
  },
  removerTexto(chave: string): void {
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
