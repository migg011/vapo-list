import { describe, it, expect, beforeEach } from "vitest";
import {
  enqueueWrite,
  extractRoomIdFromPath,
  getPendingWritesByRoom,
  hasRoomPathIntegrity,
  getPendingCount,
} from "../queue";
import { clearAllWrites } from "../storage";

describe("Isolamento da fila por sala (Fluxo 1)", () => {
  beforeEach(async () => {
    await clearAllWrites();
  });

  it("extractRoomIdFromPath extrai a sala do path salas/{roomId}/...", () => {
    expect(extractRoomIdFromPath("salas/ABCD-EFGH/items/abc")).toBe("ABCD-EFGH");
    expect(extractRoomIdFromPath("salas/ABCD-EFGH")).toBe("ABCD-EFGH");
    expect(extractRoomIdFromPath("salas/ABCD-EFGH/participantes/u1")).toBe("ABCD-EFGH");
    expect(extractRoomIdFromPath("salas")).toBeNull();
    expect(extractRoomIdFromPath("")).toBeNull();
    expect(extractRoomIdFromPath("outros/X")).toBeNull();
  });

  it("enqueueWrite ancora roomId em cada mutação", async () => {
    const id = await enqueueWrite("salas/ROOM-A/items/i1", "setDoc", { name: "Arroz" });
    const pending = await getPendingWritesByRoom("ROOM-A");
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe(id);
    expect(pending[0].roomId).toBe("ROOM-A");
  });

  it("getPendingWritesByRoom isola escritas de salas diferentes", async () => {
    await enqueueWrite("salas/ROOM-A/items/i1", "setDoc", { name: "Arroz" });
    await enqueueWrite("salas/ROOM-A/items/i2", "updateDoc", { qty: 2 });
    await enqueueWrite("salas/ROOM-B/items/i9", "setDoc", { name: "Feijão" });

    const roomA = await getPendingWritesByRoom("ROOM-A");
    const roomB = await getPendingWritesByRoom("ROOM-B");

    expect(roomA).toHaveLength(2);
    expect(roomB).toHaveLength(1);
    expect(roomA.every((w) => w.path.startsWith("salas/ROOM-A/"))).toBe(true);
    expect(roomB.every((w) => w.path.startsWith("salas/ROOM-B/"))).toBe(true);
  });

  it("hasRoomPathIntegrity detecta contaminação cross-tenant", async () => {
    await enqueueWrite("salas/ROOM-A/items/i1", "setDoc", { name: "Arroz" });
    await enqueueWrite("salas/ROOM-A/items/i2", "updateDoc", { qty: 2 });

    const roomA = await getPendingWritesByRoom("ROOM-A");
    expect(await hasRoomPathIntegrity("ROOM-A", roomA)).toBe(true);

    const contaminated = [...roomA, { ...roomA[0], id: "x", path: "salas/ROOM-B/items/i9" }];
    expect(await hasRoomPathIntegrity("ROOM-A", contaminated)).toBe(false);
  });

  it("troca de sala não redireciona mutações pendentes (paths preservados)", async () => {
    // Usuário offline na sala ROOM-A cria 3 itens, depois troca para ROOM-B.
    for (let i = 0; i < 3; i += 1) {
      await enqueueWrite(`salas/ROOM-A/items/i${i}`, "setDoc", { name: `Item ${i}` });
    }

    // Sessão nova na ROOM-B: as escritas da ROOM-A permanecem ancoradas à ROOM-A.
    const total = await getPendingCount();
    expect(total).toBe(3);
    const roomB = await getPendingWritesByRoom("ROOM-B");
    expect(roomB).toHaveLength(0);

    // Após reconexão, o replay drena para os documentos da ROOM-A — nunca ROOM-B.
    const pending = await getPendingWritesByRoom("ROOM-A");
    expect(pending.every((w) => w.path.startsWith("salas/ROOM-A/items/"))).toBe(true);
  });
});
