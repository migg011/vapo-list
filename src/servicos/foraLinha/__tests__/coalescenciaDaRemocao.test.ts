import { beforeEach, describe, expect, it } from "vitest";
import { enfileirarEscrita } from "../fila";
import { limparTodasAsEscritas, obterEscritasPendentes } from "../armazenamento";

const CAMINHO_DO_APELIDO = "salas/SALA-1/apelidos/biscoito-choc-180g";
const CHAVE_DE_DEDUPLICACAO = "apelido:SALA-1:biscoito-choc-180g";

describe("coalescência da remoção na fila offline", () => {
  beforeEach(async () => {
    await limparTodasAsEscritas();
  });

  it("um set pendente com a mesma chave não engole a remoção", async () => {
    await enfileirarEscrita(
      CAMINHO_DO_APELIDO,
      "setDoc",
      { nomeFiscal: "BISC CHOC 180G" },
      { deduplicationKey: CHAVE_DE_DEDUPLICACAO },
    );

    await enfileirarEscrita(
      CAMINHO_DO_APELIDO,
      "deleteDoc",
      null,
      { deduplicationKey: CHAVE_DE_DEDUPLICACAO },
    );

    const pendentes = await obterEscritasPendentes();

    expect(pendentes).toHaveLength(1);
    expect(pendentes[0]).toMatchObject({
      path: CAMINHO_DO_APELIDO,
      operation: "deleteDoc",
      data: null,
      deduplicationKey: CHAVE_DE_DEDUPLICACAO,
    });
  });

  it("a remoção descarta o set pendente mesmo vindo com outra chave de deduplicação", async () => {
    await enfileirarEscrita(
      CAMINHO_DO_APELIDO,
      "setDoc",
      { nomeFiscal: "BISC CHOC 180G" },
      { deduplicationKey: "apelido-primeiro-registro" },
    );

    await enfileirarEscrita(CAMINHO_DO_APELIDO, "deleteDoc", null);

    const pendentes = await obterEscritasPendentes();

    expect(pendentes.map((pendente) => pendente.operation)).toEqual(["deleteDoc"]);
  });

  it("a remoção de outro caminho não afeta o set pendente", async () => {
    await enfileirarEscrita(
      CAMINHO_DO_APELIDO,
      "setDoc",
      { nomeFiscal: "BISC CHOC 180G" },
      { deduplicationKey: CHAVE_DE_DEDUPLICACAO },
    );

    await enfileirarEscrita("salas/SALA-1/apelidos/outro-produto", "deleteDoc", null);

    const pendentes = await obterEscritasPendentes();

    expect(pendentes).toHaveLength(2);
    expect(pendentes.some((pendente) => pendente.operation === "setDoc")).toBe(true);
    expect(pendentes.some((pendente) => pendente.operation === "deleteDoc")).toBe(true);
  });
});
