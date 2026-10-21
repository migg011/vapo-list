/**
 * Registro de degradações: a operação continua, mas um recurso opcional
 * falhou (cache indisponível, listener que quebrou, cota do armazenamento
 * local). O §6 do AGENTS.md proíbe `catch` vazio — a falha precisa ficar
 * visível, em português, com a causa original.
 *
 * Em laço (frame de câmera, poll do agendador) a mesma falha se repetiria
 * dezenas de vezes por segundo: informe `chave` para registrar a
 * degradação uma única vez.
 */

export interface Degradacao {
  /** Módulo onde a falha ocorreu: vira o prefixo do registro. */
  modulo: string;
  /** O que falhou, em português. */
  mensagem: string;
  /** A causa original (Error ou valor desconhecido). */
  causa?: unknown;
  /** Registra apenas uma vez por chave — obrigatório em laço. */
  chave?: string;
}

const chavesRegistradas = new Set<string>();

export function registrarDegradacao({ modulo, mensagem, causa, chave }: Degradacao): void {
  if (chave !== undefined) {
    const id = `${modulo}:${chave}`;
    if (chavesRegistradas.has(id)) return;
    chavesRegistradas.add(id);
  }

  if (causa === undefined) console.warn(`[${modulo}] ${mensagem}`);
  else console.warn(`[${modulo}] ${mensagem}`, causa);
}
