/**
 * Base de exceções estruturadas do domínio (AGENTS §6 — modelo híbrido):
 * FALHA (rede, parse, SEFAZ, validação) vira exceção com mensagem PT-BR;
 * status de fluxo (enfileirou vs. gravou) NUNCA é exceção — continua união
 * discriminada. Nenhuma falha chega crua ao usuário: a fronteira converte
 * exceção em aviso PT-BR.
 */

export class ErroDeAplicacao extends Error {
  /** Causa raiz da falha, quando houver (substitui `Error.cause`, ausente no lib ES2020). */
  readonly causa: unknown;

  constructor(mensagem: string, causa?: unknown) {
    super(mensagem);
    this.name = "ErroDeAplicacao";
    this.causa = causa;
  }
}

export class ErroDeRede extends ErroDeAplicacao {
  constructor(mensagem: string, causa?: unknown) {
    super(mensagem, causa);
    this.name = "ErroDeRede";
  }
}

export class ErroDeValidacao extends ErroDeAplicacao {
  constructor(mensagem: string, causa?: unknown) {
    super(mensagem, causa);
    this.name = "ErroDeValidacao";
  }
}

export class ErroDePersistencia extends ErroDeAplicacao {
  constructor(mensagem: string, causa?: unknown) {
    super(mensagem, causa);
    this.name = "ErroDePersistencia";
  }
}

export class ErroDeAcessoRemovido extends ErroDeValidacao {
  constructor() {
    super("Seu acesso a esta lista foi removido. Peça ao dono para liberar sua entrada.");
    this.name = "ErroDeAcessoRemovido";
  }
}
