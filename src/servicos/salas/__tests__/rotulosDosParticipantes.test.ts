import { expect, it } from "vitest";
import { identificarApelidosRepetidos } from "../rotulosDosParticipantes";

it("distingue apelidos repetidos com @nome ou prefixos únicos e ignora apelidos únicos", () => {
  const identificadores = identificarApelidosRepetidos([
    { id: "perfil", apelido: "Ana", nomeFixo: "ana_silva" },
    { id: "abcdef1", apelido: " ANA " },
    { id: "abcdef2", apelido: "ana" },
    { id: "outra", apelido: "Maria" },
  ]);
  expect(identificadores).toEqual(new Map([
    ["perfil", "@ana_silva"], ["abcdef1", "#abcdef1"], ["abcdef2", "#abcdef2"],
  ]));
});
