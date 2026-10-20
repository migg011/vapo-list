import { describe, it, expect, beforeEach } from "vitest";
import {
  enfileirarEscrita,
  extrairIdDaSalaDoCaminho,
  obterEscritasPendentesPorSala,
  possuiIntegridadeDoCaminhoDaSala,
  obterQuantidadeDePendentes,
} from "../fila";
import { limparTodasAsEscritas } from "../armazenamento";

describe("Isolamento da fila por sala (Fluxo 1)", () => {
  beforeEach(async () => {
    await limparTodasAsEscritas();
  });

  it("extractRoomIdFromPath extrai a sala do path salas/{roomId}/...", () => {
    expect(extrairIdDaSalaDoCaminho("salas/ABCD-EFGH/items/abc")).toBe("ABCD-EFGH");
    expect(extrairIdDaSalaDoCaminho("salas/ABCD-EFGH")).toBe("ABCD-EFGH");
    expect(extrairIdDaSalaDoCaminho("salas/ABCD-EFGH/participantes/u1")).toBe("ABCD-EFGH");
    expect(extrairIdDaSalaDoCaminho("salas")).toBeNull();
    expect(extrairIdDaSalaDoCaminho("")).toBeNull();
    expect(extrairIdDaSalaDoCaminho("outros/X")).toBeNull();
  });

  it("enqueueWrite ancora roomId em cada mutação", async () => {
    const id = await enfileirarEscrita("salas/ROOM-A/items/i1", "setDoc", { name: "Arroz" });
    const pending = await obterEscritasPendentesPorSala("ROOM-A");
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe(id);
    expect(pending[0].roomId).toBe("ROOM-A");
  });

  it("getPendingWritesByRoom isola escritas de salas diferentes", async () => {
    await enfileirarEscrita("salas/ROOM-A/items/i1", "setDoc", { name: "Arroz" });
    await enfileirarEscrita("salas/ROOM-A/items/i2", "updateDoc", { qty: 2 });
    await enfileirarEscrita("salas/ROOM-B/items/i9", "setDoc", { name: "Feijão" });

    const roomA = await obterEscritasPendentesPorSala("ROOM-A");
    const roomB = await obterEscritasPendentesPorSala("ROOM-B");

    expect(roomA).toHaveLength(2);
    expect(roomB).toHaveLength(1);
    expect(roomA.every((w) => w.path.startsWith("salas/ROOM-A/"))).toBe(true);
    expect(roomB.every((w) => w.path.startsWith("salas/ROOM-B/"))).toBe(true);
  });

  it("hasRoomPathIntegrity detecta contaminação cross-tenant", async () => {
    await enfileirarEscrita("salas/ROOM-A/items/i1", "setDoc", { name: "Arroz" });
    await enfileirarEscrita("salas/ROOM-A/items/i2", "updateDoc", { qty: 2 });

    const roomA = await obterEscritasPendentesPorSala("ROOM-A");
    expect(await possuiIntegridadeDoCaminhoDaSala("ROOM-A", roomA)).toBe(true);

    const contaminated = [...roomA, { ...roomA[0], id: "x", path: "salas/ROOM-B/items/i9" }];
    expect(await possuiIntegridadeDoCaminhoDaSala("ROOM-A", contaminated)).toBe(false);
  });

  it("troca de sala não redireciona mutações pendentes (paths preservados)", async () => {
    // Usuário offline na sala ROOM-A cria 3 itens, depois troca para ROOM-B.
    for (let i = 0; i < 3; i += 1) {
      await enfileirarEscrita(`salas/ROOM-A/items/i${i}`, "setDoc", { name: `Item ${i}` });
    }

    // Sessão nova na ROOM-B: as escritas da ROOM-A permanecem ancoradas à ROOM-A.
    const total = await obterQuantidadeDePendentes();
    expect(total).toBe(3);
    const roomB = await obterEscritasPendentesPorSala("ROOM-B");
    expect(roomB).toHaveLength(0);

    // Após reconexão, a reprodução drena para os documentos da ROOM-A — nunca ROOM-B.
    const pending = await obterEscritasPendentesPorSala("ROOM-A");
    expect(pending.every((w) => w.path.startsWith("salas/ROOM-A/items/"))).toBe(true);
  });
});
