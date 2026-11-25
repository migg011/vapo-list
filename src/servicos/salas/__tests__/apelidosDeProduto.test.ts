import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";
import { chaveDoApelido } from "../chaveDoApelido";
import { carregarApelidos, registrarApelidoDeProduto } from "../apelidosDeProduto";

const estadoDoBanco = vi.hoisted(() => ({ db: "banco-de-teste" as string | null }));

const escreverNoFirestoreSpy = vi.hoisted(() => vi.fn());
const setDocSpy = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const getDocsSpy = vi.hoisted(() => vi.fn());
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
  getDocs: getDocsSpy,
  serverTimestamp: vi.fn(() => "instante-do-servidor"),
  setDoc: setDocSpy,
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

describe("leitura dos apelidos da sala", () => {
  it("devolve o mapa pela chave do documento", async () => {
    const chave = chaveDoApelido("BISC CHOC 180G") ?? "chave";
    getDocsSpy.mockResolvedValue({
      docs: [documentoLido(chave, {
        chaveFiscal: chave,
        rotuloFiscal: "BISC CHOC 180G",
        nomePlanejado: "biscoito",
        confirmadoEm: { toMillis: () => 123 },
        origem: "manual",
      })],
    });

    const apelidos = await carregarApelidos("SALA-1");
    expect(apelidos[chave]).toMatchObject({ nomePlanejado: "biscoito", confirmadoEm: 123 });
    expect(collectionSpy).toHaveBeenCalledWith(expect.anything(), "salas", "SALA-1", "apelidos");
  });

  it("ignora documento corrompido e registra a degradação sem derrubar a leitura", async () => {
    const chave = chaveDoApelido("BISC CHOC 180G") ?? "chave";
    getDocsSpy.mockResolvedValue({
      docs: [
        documentoLido("sem-origem", { nomePlanejado: "biscoito", origem: "automatico" }),
        documentoLido(chave, {
          chaveFiscal: chave, rotuloFiscal: "BISC CHOC 180G", nomePlanejado: "biscoito", confirmadoEm: 1, origem: "manual",
        }),
      ],
    });

    const apelidos = await carregarApelidos("SALA-1");
    expect(Object.keys(apelidos)).toEqual([chave]);
    expect(degradacaoSpy).toHaveBeenCalledWith(expect.objectContaining({
      modulo: "ApelidosDeProduto", chave: "apelido-ilegivel",
    }));
  });

  it("sem banco disponível, falha como erro de persistência", async () => {
    estadoDoBanco.db = null;
    await expect(carregarApelidos("SALA-1")).rejects.toBeInstanceOf(ErroDePersistencia);
  });
});
