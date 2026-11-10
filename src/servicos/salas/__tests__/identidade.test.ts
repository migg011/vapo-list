import { expect, it } from "vitest";
import { validarApelido, validarNomeFixo } from "../identidade";

it("reserva o mesmo nome para grafias com maiúsculas, espaços externos e arroba", () => {
  expect(validarNomeFixo(" @MiGuel_27 ")).toBe("miguel_27");
  expect(validarNomeFixo("miguel_27")).toBe("miguel_27");
});

it.each(["m", "1ana", "ábc", "ana/maria", "ana maria", "a".repeat(25)])("recusa o nome fixo inválido %s", (nome) => {
  expect(() => validarNomeFixo(nome)).toThrow("Use de 3 a 24 caracteres");
});

it("preserva acentos e espaços internos no apelido e recusa conteúdo fora do formato", () => {
  expect(validarApelido("  João da Silva  ")).toBe("João da Silva");
  expect(() => validarApelido("Ana\nMaria")).toThrow("Use um apelido");
  expect(() => validarApelido("<Ana>")).toThrow("Use um apelido");
  expect(() => validarApelido("")).toThrow("Use um apelido");
  expect(() => validarApelido("a".repeat(33))).toThrow("Use um apelido");
});
