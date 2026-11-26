import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";
import { chaveDoApelido } from "../chaveDoApelido";
import { carregarApelidos, esquecerApelidoDeProduto, registrarApelidoDeProduto } from "../apelidosDeProduto";

const estadoDoBanco = vi.hoisted(() => ({ db: "banco-de-teste" as string | null }));

const escreverNoFirestoreSpy = vi.hoisted(() => vi.fn());
const setDocSpy = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const deleteDocSpy = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const observarInstantaneo = vi.hoisted(() => vi.fn());
const cancelarObservacao = vi.hoisted(() => vi.fn());
const collectionSpy = vi.hoisted(() => vi.fn((...segmentos: unknown[]) => ({ segmentos })));
const docSpy = vi.hoisted(() => vi.fn((...segmentos: unknown[]) => ({ segmentos })));
const degradacaoSpy = vi.hoisted(() => vi.fn());

vi.mock("@/biblioteca/firebase", () => ({
  get db() {
    return estadoDoBanco.db;
  },
}));

vi.mock("@/servicos/foraLinha/escritaNoFirestore", () => ({
  escreverNoFirestore: escreverNoFirestoreSpy,
}));

vi.mock("@/servicos/persistencia/firestore", () => ({
  collection: collectionSpy,
  doc: docSpy,
  onSnapshot: observarInstantaneo,
  serverTimestamp: vi.fn(() => "instante-do-servidor"),
  setDoc: setDocSpy,
  deleteDoc: deleteDocSpy,
}));

vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: degradacaoSpy,
}));

function documentoLido(
  id: string,
  campos: Record<string, unknown>,
): { id: string; data: () => Record<string, unknown> } {
  return { id, data: () => campos };
}

beforeEach(() => {
  vi.clearAllMocks();
  observarInstantaneo.mockReturnValue(cancelarObservacao);
  estadoDoBanco.db = "banco-de-teste";
  escreverNoFirestoreSpy.mockResolvedValue({ kind: "queued", id: "fila-1" });
});

describe("gravação do apelido de produto", () => {
  it("grava pelo ponto único, no caminho da sala, com a chave determinística", async () => {
    const apelido = await registrarApelidoDeProduto({
      idDaSala: "SALA-1",
      nomeFiscal: "BISC CHOC 180G",
      nomePlanejado: "biscoito",
    });

    const chave = chaveDoApelido("BISC CHOC 180G");
    expect(escreverNoFirestoreSpy).toHaveBeenCalledWith(expect.objectContaining({
      caminho: `salas/SALA-1/apelidos/${chave}`,
      operacao: "setDoc",
      prioridade: "low",
      chaveDeDeduplicacao: `apelido:SALA-1:${chave}`,
    }));
    expect(escreverNoFirestoreSpy.mock.calls[0][0].dados).toMatchObject({
      chaveFiscal: chave,
      rotuloFiscal: "BISC CHOC 180G",
      nomePlanejado: "biscoito",
      origem: "manual",
    });
    expect(apelido).toMatchObject({ chaveFiscal: chave, nomePlanejado: "biscoito", origem: "manual" });
  });

  it("confirmar o mesmo par duas vezes reusa o mesmo documento", async () => {
    await registrarApelidoDeProduto({ idDaSala: "SALA-1", nomeFiscal: "BISC CHOC 180G", nomePlanejado: "biscoito" });
    await registrarApelidoDeProduto({ idDaSala: "SALA-1", nomeFiscal: "BISC CHOC 180G", nomePlanejado: "biscoito" });

    const caminhos = escreverNoFirestoreSpy.mock.calls.map(([configuracao]) => configuracao.caminho);
    expect(caminhos).toHaveLength(2);
    expect(caminhos[0]).toBe(caminhos[1]);
  });

  it("isola salas diferentes em documentos diferentes", async () => {
    await registrarApelidoDeProduto({ idDaSala: "SALA-1", nomeFiscal: "BISC CHOC 180G", nomePlanejado: "biscoito" });
    await registrarApelidoDeProduto({ idDaSala: "SALA-2", nomeFiscal: "BISC CHOC 180G", nomePlanejado: "biscoito" });

    const [primeiro, segundo] = escreverNoFirestoreSpy.mock.calls.map(([configuracao]) => configuracao.caminho);
    expect(primeiro).not.toBe(segundo);
    expect(primeiro).toContain("SALA-1");
    expect(segundo).toContain("SALA-2");
  });

  it("transforma a falha da escrita em exceção estruturada", async () => {
    escreverNoFirestoreSpy.mockResolvedValue({ kind: "error", error: "permission-denied" });
    await expect(registrarApelidoDeProduto({
      idDaSala: "SALA-1", nomeFiscal: "BISC CHOC 180G", nomePlanejado: "biscoito",
    })).rejects.toBeInstanceOf(ErroDePersistencia);
  });

  it("recusa nome fiscal vazio ou planejado em branco antes de escrever", async () => {
    await expect(registrarApelidoDeProduto({
      idDaSala: "SALA-1", nomeFiscal: "???", nomePlanejado: "biscoito",
    })).rejects.toBeInstanceOf(ErroDeValidacao);
    await expect(registrarApelidoDeProduto({
      idDaSala: "SALA-1", nomeFiscal: "BISC CHOC 180G", nomePlanejado: "   ",
    })).rejects.toBeInstanceOf(ErroDeValidacao);
    expect(escreverNoFirestoreSpy).not.toHaveBeenCalled();
  });
});

type InstantaneoDeTeste = { docs: ReturnType<typeof documentoLido>[] };

function emitirInstantaneo(documentos: InstantaneoDeTeste["docs"]): void {
  const receber: (instantaneo: InstantaneoDeTeste) => void = observarInstantaneo.mock.calls[0][1];
  receber({ docs: documentos });
}

describe("leitura dos apelidos da sala", () => {
  it("devolve o mapa pela chave do documento", () => {
    const chave = chaveDoApelido("BISC CHOC 180G") ?? "chave";
    const aoAtualizar = vi.fn();
    carregarApelidos({ idDaSala: "SALA-1", aoAtualizar, aoFalhar: vi.fn() });
    emitirInstantaneo([documentoLido(chave, {
      chaveFiscal: chave, rotuloFiscal: "BISC CHOC 180G", nomePlanejado: "biscoito",
      confirmadoEm: { toMillis: () => 123 }, origem: "manual",
    })]);
    expect(aoAtualizar).toHaveBeenCalledWith({ [chave]: expect.objectContaining({ nomePlanejado: "biscoito", confirmadoEm: 123 }) });
    expect(collectionSpy).toHaveBeenCalledWith(expect.anything(), "salas", "SALA-1", "apelidos");
  });

  it("ignora documento corrompido e registra a degradação sem derrubar a leitura", () => {
    const chave = chaveDoApelido("BISC CHOC 180G") ?? "chave";
    const aoAtualizar = vi.fn();
    carregarApelidos({ idDaSala: "SALA-1", aoAtualizar, aoFalhar: vi.fn() });
    emitirInstantaneo([
      documentoLido("sem-origem", { nomePlanejado: "biscoito", origem: "automatico" }),
      documentoLido(chave, { chaveFiscal: chave, rotuloFiscal: "BISC CHOC 180G", nomePlanejado: "biscoito", confirmadoEm: 1, origem: "manual" }),
    ]);
    expect(Object.keys(aoAtualizar.mock.calls[0][0])).toEqual([chave]);
    expect(degradacaoSpy).toHaveBeenCalledWith(expect.objectContaining({ modulo: "ApelidosDeProduto", chave: "apelido-ilegivel" }));
  });

  it("sem banco disponível, falha como erro de persistência", () => {
    estadoDoBanco.db = null;
    expect(() => carregarApelidos({ idDaSala: "SALA-1", aoAtualizar: vi.fn(), aoFalhar: vi.fn() })).toThrow(ErroDePersistencia);
  });

  it("publica aprendizagem, alteração e remoção usando a mesma assinatura", () => {
    const aoAtualizar = vi.fn();
    carregarApelidos({ idDaSala: "SALA-1", aoAtualizar, aoFalhar: vi.fn() });
    emitirInstantaneo([documentoLido("chave", { chaveFiscal: "chave", rotuloFiscal: "BISC", nomePlanejado: "biscoito", origem: "manual" })]);
    emitirInstantaneo([documentoLido("chave", { chaveFiscal: "chave", rotuloFiscal: "BISC", nomePlanejado: "bolacha", origem: "manual" })]);
    emitirInstantaneo([]);
    expect(aoAtualizar).toHaveBeenNthCalledWith(1, { chave: expect.objectContaining({ nomePlanejado: "biscoito" }) });
    expect(aoAtualizar).toHaveBeenNthCalledWith(2, { chave: expect.objectContaining({ nomePlanejado: "bolacha" }) });
    expect(aoAtualizar).toHaveBeenNthCalledWith(3, {});
    expect(observarInstantaneo).toHaveBeenCalledTimes(1);
    expect(escreverNoFirestoreSpy).not.toHaveBeenCalled();
  });

  it("devolve a função que cancela a assinatura do Firestore", () => {
    const cancelar = carregarApelidos({ idDaSala: "SALA-1", aoAtualizar: vi.fn(), aoFalhar: vi.fn() });
    cancelar();
    expect(cancelarObservacao).toHaveBeenCalledTimes(1);
  });

  it("encaminha falhas da assinatura como erro estruturado preservando a causa", () => {
    const aoAtualizar = vi.fn();
    const aoFalhar = vi.fn();
    carregarApelidos({ idDaSala: "SALA-1", aoAtualizar, aoFalhar });
    const receberFalha: (erro: Error) => void = observarInstantaneo.mock.calls[0][2];
    const causa = new Error("permission-denied");
    receberFalha(causa);
    expect(aoFalhar).toHaveBeenCalledWith(expect.any(ErroDePersistencia));
    expect(aoFalhar.mock.calls[0][0]).toMatchObject({ causa });
    expect(aoAtualizar).not.toHaveBeenCalled();
  });

  it("converte a falha ao iniciar a assinatura em erro de persistência", () => {
    observarInstantaneo.mockImplementationOnce(() => { throw new Error("Falha simulada no SDK."); });
    expect(() => carregarApelidos({ idDaSala: "SALA-1", aoAtualizar: vi.fn(), aoFalhar: vi.fn() })).toThrow(ErroDePersistencia);
  });
});

describe("remoção do apelido de produto", () => {
  it("remove pelo ponto único, no caminho da sala, com a chave determinística", async () => {
    await esquecerApelidoDeProduto({ idDaSala: "SALA-1", chaveFiscal: "biscoito-choc-180g" });

    expect(escreverNoFirestoreSpy).toHaveBeenCalledWith(expect.objectContaining({
      caminho: "salas/SALA-1/apelidos/biscoito-choc-180g",
      operacao: "deleteDoc",
      prioridade: "low",
      chaveDeDeduplicacao: "apelido:SALA-1:biscoito-choc-180g",
    }));
    // O ponto único executa o callback somente na escrita direta, nunca ao enfileirar.
    const configuracao: { escritaDireta: () => Promise<void> } = escreverNoFirestoreSpy.mock.calls[0][0];
    expect(deleteDocSpy).not.toHaveBeenCalled();
    await configuracao.escritaDireta();
    expect(docSpy).toHaveBeenCalledWith("banco-de-teste", "salas", "SALA-1", "apelidos", "biscoito-choc-180g");
    expect(deleteDocSpy).toHaveBeenCalledWith(expect.anything());
  });

  it("é idempotente: esquecer duas vezes não lança", async () => {
    await esquecerApelidoDeProduto({ idDaSala: "SALA-1", chaveFiscal: "biscoito-choc-180g" });
    await expect(esquecerApelidoDeProduto({ idDaSala: "SALA-1", chaveFiscal: "biscoito-choc-180g" })).resolves.toBeUndefined();
  });

  it("transforma a falha da escrita em exceção estruturada", async () => {
    escreverNoFirestoreSpy.mockResolvedValue({ kind: "error", error: "permission-denied" });
    await expect(esquecerApelidoDeProduto({
      idDaSala: "SALA-1", chaveFiscal: "biscoito-choc-180g",
    })).rejects.toBeInstanceOf(ErroDePersistencia);
  });

  it("recusa chave fiscal vazia antes de escrever", async () => {
    await expect(esquecerApelidoDeProduto({
      idDaSala: "SALA-1", chaveFiscal: "   ",
    })).rejects.toBeInstanceOf(ErroDeValidacao);
    expect(escreverNoFirestoreSpy).not.toHaveBeenCalled();
  });

  it.each(["../outro", "produto/outro", ".", "..", " chave "])("recusa chave que não identifica um único documento: %s", async (chaveFiscal) => {
    await expect(esquecerApelidoDeProduto({ idDaSala: "SALA-1", chaveFiscal })).rejects.toBeInstanceOf(ErroDeValidacao);
    expect(escreverNoFirestoreSpy).not.toHaveBeenCalled();
  });

  it("isola salas diferentes: remover de uma não afeta a outra", async () => {
    await esquecerApelidoDeProduto({ idDaSala: "SALA-1", chaveFiscal: "biscoito-choc-180g" });
    await esquecerApelidoDeProduto({ idDaSala: "SALA-2", chaveFiscal: "biscoito-choc-180g" });

    const [primeiro, segundo] = escreverNoFirestoreSpy.mock.calls.map(([configuracao]) => configuracao.caminho);
    expect(primeiro).not.toBe(segundo);
    expect(primeiro).toContain("SALA-1");
    expect(segundo).toContain("SALA-2");
  });

  it("sem banco disponível, falha como erro de persistência", async () => {
    estadoDoBanco.db = null;
    await expect(esquecerApelidoDeProduto({ idDaSala: "SALA-1", chaveFiscal: "biscoito-choc-180g" })).rejects.toBeInstanceOf(ErroDePersistencia);
  });
});
