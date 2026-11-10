import { expect, it } from "vitest";
import { calcularPresencas } from "../presencaNaLista";

it("mostra um perfil por vez mesmo com duas abas e oculta sinais vencidos ou muito adiantados", () => {
  const sinais = [
    { uid: "ana", atualizadoEm: 10_000, validoAte: 22_000 },
    { uid: "ana", atualizadoEm: 14_000, validoAte: 26_000 },
    { uid: "bia", atualizadoEm: 8_000, validoAte: 20_000 },
    { uid: "carla", atualizadoEm: 26_000, validoAte: 38_000 },
    { uid: "davi", atualizadoEm: 9_000, validoAte: 25_000 },
  ];
  expect(calcularPresencas(sinais, 21_000)).toEqual({ uids: new Set(["ana"]), proximaExpiracao: 22_000 });
  expect(calcularPresencas(sinais.slice(0, 2), 22_000)).toEqual({ uids: new Set(["ana"]), proximaExpiracao: 26_000 });
  expect(calcularPresencas(sinais.slice(0, 2), 26_000).uids.size).toBe(0);
});
