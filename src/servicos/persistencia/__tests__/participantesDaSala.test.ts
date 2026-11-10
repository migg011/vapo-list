import { expect, it, vi } from "vitest";
import { acompanharParticipantesDaSala, removerProprioVinculo } from "../participantesDaSala";

const { colecao, acompanhar, parar, documento, transacionar } = vi.hoisted(() => ({
  colecao: vi.fn(), acompanhar: vi.fn(), parar: vi.fn(), documento: vi.fn(), transacionar: vi.fn(),
}));

vi.mock("@/biblioteca/firebase", () => ({ db: {} }));
vi.mock("../firestore", () => ({
  collection: colecao, onSnapshot: acompanhar, doc: documento, runTransaction: transacionar,
}));

it("lê o nome antigo e o atual apenas do vínculo confirmado na sala solicitada", () => {
  acompanhar.mockReturnValueOnce(parar);
  const receber = vi.fn();
  const cancelar = acompanharParticipantesDaSala("SALA-1", receber, vi.fn());
  expect(colecao).toHaveBeenCalledWith({}, "salas", "SALA-1", "participantes");

  const [, , emitir] = acompanhar.mock.calls[0];
  emitir({ metadata: { fromCache: true }, docs: [] });
  emitir({ metadata: { hasPendingWrites: true }, docs: [] });
  expect(receber).not.toHaveBeenCalled();

  emitir({
    metadata: { fromCache: false, hasPendingWrites: false },
    docs: [
      { id: "antigo", ref: { path: "salas/SALA-1/participantes/antigo" }, data: () => ({ name: "Bia", uid: "outro" }) },
      { id: "atual", ref: { path: "salas/SALA-1/participantes/atual" }, data: () => ({ nome: " Ana " }) },
    ],
  });
  expect(receber).toHaveBeenCalledWith([{ id: "atual", nome: "Ana" }, { id: "antigo", nome: "Bia" }]);
  cancelar();
  expect(parar).toHaveBeenCalledOnce();
});

it("recusa a saída sem internet sem enfileirar a remoção do vínculo", async () => {
  const conexao = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  try {
    await expect(removerProprioVinculo("SALA-1", "pessoa")).rejects.toThrow("Conecte-se");
    expect(transacionar).not.toHaveBeenCalled();
  } finally {
    conexao.mockRestore();
  }
});
