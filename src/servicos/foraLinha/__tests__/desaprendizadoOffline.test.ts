import { beforeEach, describe, expect, it } from "vitest";
import { limparTodasAsEscritas, obterEscritasPendentes } from "../armazenamento";
import { reiniciarBandeirasOffline } from "../bandeirasDeFuncionalidade";
import { concluirEscrita, desenfileirarProxima, enfileirarEscrita } from "../fila";

const CAMINHO = "salas/SALA-1/apelidos/biscoito";
const OPCOES = { deduplicationKey: "apelido:SALA-1:biscoito" };

describe("desaprendizado na fila offline", () => {
  beforeEach(async () => {
    reiniciarBandeirasOffline();
    await limparTodasAsEscritas();
  });

  it("esquecer substitui a aprendizagem pendente sem alterar outra sala", async () => {
    await enfileirarEscrita(CAMINHO, "setDoc", { nomePlanejado: "biscoito" }, OPCOES);
    await enfileirarEscrita("salas/SALA-2/apelidos/biscoito", "setDoc", { nomePlanejado: "bolacha" });
    await enfileirarEscrita(CAMINHO, "deleteDoc", null, OPCOES);

    const pendentes = await obterEscritasPendentes();
    expect(pendentes).toHaveLength(2);
    expect(pendentes.find((escrita) => escrita.path === CAMINHO)).toMatchObject({ operation: "deleteDoc", data: null });
    expect(pendentes.find((escrita) => escrita.path.includes("SALA-2"))).toMatchObject({ operation: "setDoc", data: { nomePlanejado: "bolacha" } });
  });

  it("reaprender depois de esquecer reproduz a exclusão antes da nova aprendizagem", async () => {
    await enfileirarEscrita(CAMINHO, "deleteDoc", null, OPCOES);
    await enfileirarEscrita(CAMINHO, "setDoc", { nomePlanejado: "bolacha" }, OPCOES);

    const exclusao = await desenfileirarProxima();
    expect(exclusao).toMatchObject({ operation: "deleteDoc", data: null });
    if (!exclusao) throw new Error("A exclusão deveria estar na fila.");
    await concluirEscrita(exclusao.id);
    expect(await desenfileirarProxima()).toMatchObject({ operation: "setDoc", data: { nomePlanejado: "bolacha" } });
  });
});
