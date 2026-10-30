import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const estadoDoBanco = vi.hoisted(() => ({ db: "banco-de-teste" as string | null }));

const escreverNoFirestoreSpy = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ kind: "queued", id: "fila-1" }),
);
const updateDocSpy = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const docSpy = vi.hoisted(() =>
  vi.fn((...segmentos: unknown[]) => ({ segmentos })),
);
const degradacaoSpy = vi.hoisted(() => vi.fn());

vi.mock("@/servicos/foraLinha/escritaNoFirestore", () => ({
  escreverNoFirestore: escreverNoFirestoreSpy,
}));

vi.mock("@/biblioteca/firebase", () => ({
  get db() {
    return estadoDoBanco.db;
  },
}));

vi.mock("@/servicos/persistencia/firestore", () => ({
  doc: docSpy,
  updateDoc: updateDocSpy,
  serverTimestamp: vi.fn(() => "instante-do-servidor"),
}));

vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: degradacaoSpy,
}));

import { marcarSalaAtiva } from "../atividadeDaSala";

interface ConfiguracaoRegistrada {
  caminho: string;
  operacao: string;
  dados: Record<string, unknown>;
  escritaDireta: () => Promise<void>;
  prioridade?: string;
  chaveDeDeduplicacao?: string;
}

function configuracaoDaChamada(indice = 0): ConfiguracaoRegistrada {
  return escreverNoFirestoreSpy.mock.calls[indice][0] as ConfiguracaoRegistrada;
}

describe("marcarSalaAtiva", () => {
  beforeEach(() => {
    estadoDoBanco.db = "banco-de-teste";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-30T12:00:00.000Z"));
    escreverNoFirestoreSpy.mockClear();
    updateDocSpy.mockClear();
    docSpy.mockClear();
    degradacaoSpy.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("escreve pelo ponto único, no caminho da sala e com prioridade baixa", () => {
    marcarSalaAtiva("sala-do-ponto-unico");

    expect(escreverNoFirestoreSpy).toHaveBeenCalledTimes(1);
    expect(configuracaoDaChamada()).toMatchObject({
      caminho: "salas/sala-do-ponto-unico",
      operacao: "updateDoc",
      prioridade: "low",
      chaveDeDeduplicacao: "atividade:sala-do-ponto-unico",
    });
  });

  it("enfileira o instante serializável para o replay reconstruir o serverTimestamp", () => {
    marcarSalaAtiva("sala-do-instante");

    expect(configuracaoDaChamada().dados).toEqual({
      lastActivity: { __type: "__serverTimestamp__" },
    });
  });

  it("a escrita direta atualiza o documento da sala com o instante do servidor", async () => {
    marcarSalaAtiva("sala-da-escrita-direta");

    await configuracaoDaChamada().escritaDireta();

    expect(docSpy).toHaveBeenCalledWith("banco-de-teste", "salas", "sala-da-escrita-direta");
    expect(updateDocSpy).toHaveBeenCalledWith(
      { segmentos: ["banco-de-teste", "salas", "sala-da-escrita-direta"] },
      { lastActivity: "instante-do-servidor" },
    );
  });

  it("não repete a escrita dentro da janela de 30 s", () => {
    marcarSalaAtiva("sala-do-antiflood");
    vi.advanceTimersByTime(29_999);

    marcarSalaAtiva("sala-do-antiflood");

    expect(escreverNoFirestoreSpy).toHaveBeenCalledTimes(1);
  });

  it("volta a escrever depois de 30 s", () => {
    marcarSalaAtiva("sala-da-janela");
    vi.advanceTimersByTime(30_000);

    marcarSalaAtiva("sala-da-janela");

    expect(escreverNoFirestoreSpy).toHaveBeenCalledTimes(2);
  });

  it("o anti-flood é por sala, não global", () => {
    marcarSalaAtiva("sala-a");
    marcarSalaAtiva("sala-b");

    expect(escreverNoFirestoreSpy).toHaveBeenCalledTimes(2);
  });

  it("não escreve sem Firestore inicializado", () => {
    estadoDoBanco.db = null;

    marcarSalaAtiva("sala-sem-banco");

    expect(escreverNoFirestoreSpy).not.toHaveBeenCalled();
  });

  it("registra a degradação quando o ponto único rejeita", async () => {
    const erro = new Error("IndexedDB indisponível");
    escreverNoFirestoreSpy.mockRejectedValueOnce(erro);

    marcarSalaAtiva("sala-da-degradacao");
    await Promise.resolve();

    expect(degradacaoSpy).toHaveBeenCalledWith(
      expect.objectContaining({ modulo: "AtividadeDaSala", causa: erro }),
    );
  });
});
