import { describe, it, expect } from "vitest";
import {
  ehCodigoDeSalaValido,
  gerarCodigoDeSala,
  normalizarCodigoDeSala,
  validarCodigoDeSala,
} from "../codigoDaSala";
import {
  LIMITE_DO_ROTULO_DE_SALA,
  esquecerSala,
  mesclarIndices,
  registrarSala,
  renomearSala,
  validarRotuloDeSala,
  type SalaDoIndice,
} from "../indiceDeSalas";

function sala(
  idDaSala: string,
  rotulo: string,
  atualizadaEm: number,
  papel: SalaDoIndice["papel"] = "dono",
): SalaDoIndice {
  return { idDaSala, rotulo, papel, criadaEm: 1, atualizadaEm };
}

describe("codigoDaSala", () => {
  it("gera códigos no contrato da sala, sem os caracteres ambíguos", () => {
    for (let rodada = 0; rodada < 100; rodada += 1) {
      const codigo = gerarCodigoDeSala();
      expect(codigo).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
      expect(codigo).not.toMatch(/[IO01]/);
    }
  });

  it("normaliza espaços e caixa antes de validar", () => {
    expect(normalizarCodigoDeSala("  abcd-efgh ")).toBe("ABCD-EFGH");
    expect(validarCodigoDeSala("abcd-efgh")).toBe("ABCD-EFGH");
  });

  it("aceita o contrato do §9 (4 a 16 caracteres)", () => {
    expect(ehCodigoDeSalaValido("ABCD")).toBe(true);
    expect(ehCodigoDeSalaValido("ABCD-EFGH")).toBe(true);
    expect(ehCodigoDeSalaValido("A".repeat(16))).toBe(true);
  });

  it("recusa vazio, curto demais, longo demais e caracteres de caminho", () => {
    expect(() => validarCodigoDeSala("   ")).toThrow("Código de sala vazio");
    expect(ehCodigoDeSalaValido("ABC")).toBe(false);
    expect(ehCodigoDeSalaValido("A".repeat(17))).toBe(false);
    expect(ehCodigoDeSalaValido("ABCD/EFGH")).toBe(false);
    expect(ehCodigoDeSalaValido("ABCD.EFGH")).toBe(false);
  });
});

describe("rotulo de sala", () => {
  it("colapsa espaços internos e apara as pontas", () => {
    expect(validarRotuloDeSala("  contas   da   casa  ")).toBe("contas da casa");
  });

  it("recusa rótulo vazio, com HTML e acima do limite", () => {
    expect(() => validarRotuloDeSala("   ")).toThrow("não pode ficar vazio");
    expect(() => validarRotuloDeSala("<script>")).toThrow("não pode conter");
    expect(() => validarRotuloDeSala("a".repeat(LIMITE_DO_ROTULO_DE_SALA + 1))).toThrow(
      "no máximo",
    );
  });
});

describe("registrarSala", () => {
  it("cria a entrada com o código como rótulo padrão", () => {
    const salas = registrarSala([], {
      idDaSala: "abcd-efgh",
      papel: "dono",
      agora: 10,
    });

    expect(salas).toEqual([
      {
        idDaSala: "ABCD-EFGH",
        rotulo: "ABCD-EFGH",
        papel: "dono",
        criadaEm: 10,
        atualizadaEm: 10,
      },
    ]);
  });

  it("cria a entrada com o rótulo informado", () => {
    const salas = registrarSala([], {
      idDaSala: "ABCD-EFGH",
      rotulo: "  mercado  ",
      papel: "participante",
      agora: 10,
    });

    expect(salas[0].rotulo).toBe("mercado");
    expect(salas[0].papel).toBe("participante");
  });

  it("atualiza o papel sem apagar o rótulo e só avança a versão", () => {
    const inicial = [sala("ABCD-EFGH", "mercado", 50)];

    const salas = registrarSala(inicial, {
      idDaSala: "ABCD-EFGH",
      papel: "participante",
      agora: 30,
    });

    expect(salas[0].rotulo).toBe("mercado");
    expect(salas[0].papel).toBe("participante");
    // O relógio "atrasado" não faz a versão retroceder.
    expect(salas[0].atualizadaEm).toBe(50);
    expect(salas[0].criadaEm).toBe(1);
  });

  it("sem papel informado cria como participante e preserva o papel existente", () => {
    const criada = registrarSala([], { idDaSala: "ABCD-EFGH", agora: 10 });
    expect(criada[0].papel).toBe("participante");

    const comDono = [sala("ABCD-EFGH", "mercado", 50)];
    const mantida = registrarSala(comDono, { idDaSala: "ABCD-EFGH", agora: 90 });

    expect(mantida).toBe(comDono);
    expect(mantida[0].papel).toBe("dono");
  });

  it("com o mesmo conteúdo devolve a mesma referência (sem churn)", () => {
    const inicial = [sala("ABCD-EFGH", "mercado", 50)];

    const salas = registrarSala(inicial, {
      idDaSala: "ABCD-EFGH",
      papel: "dono",
      agora: 90,
    });

    expect(salas).toBe(inicial);
  });

  it("recusa id de sala fora do contrato", () => {
    expect(() =>
      registrarSala([], { idDaSala: "AB", papel: "dono", agora: 1 }),
    ).toThrow();
  });
});

describe("renomearSala", () => {
  it("troca o rótulo e avança a versão", () => {
    const salas = renomearSala([sala("ABCD-EFGH", "mercado", 10)], {
      idDaSala: "ABCD-EFGH",
      rotulo: "contas",
      agora: 20,
    });

    expect(salas[0].rotulo).toBe("contas");
    expect(salas[0].atualizadaEm).toBe(20);
  });

  it("renomear para o mesmo rótulo devolve a mesma referência", () => {
    const inicial = [sala("ABCD-EFGH", "mercado", 10)];

    const salas = renomearSala(inicial, {
      idDaSala: "ABCD-EFGH",
      rotulo: " mercado ",
      agora: 20,
    });

    expect(salas).toBe(inicial);
  });

  it("recusa renomear sala ausente do índice", () => {
    expect(() =>
      renomearSala([], { idDaSala: "ABCD-EFGH", rotulo: "contas", agora: 1 }),
    ).toThrow("não está no índice");
  });
});

describe("esquecerSala", () => {
  it("remove a entrada e preserva a referência quando não há o que remover", () => {
    const inicial = [sala("AAAA-AAAA", "mercado", 1), sala("BBBB-BBBB", "contas", 1)];

    const semMercado = esquecerSala(inicial, "AAAA-AAAA");
    expect(semMercado.map((s) => s.idDaSala)).toEqual(["BBBB-BBBB"]);

    expect(esquecerSala(inicial, "CCCC-CCCC")).toBe(inicial);
  });
});

describe("mesclarIndices", () => {
  it("une as salas dos dois lados", () => {
    const mesclado = mesclarIndices(
      [sala("AAAA-AAAA", "mercado", 10)],
      [sala("BBBB-BBBB", "contas", 10)],
    );

    expect(mesclado.map((s) => s.idDaSala)).toEqual(["BBBB-BBBB", "AAAA-AAAA"]);
  });

  it("a versão mais nova vence dos dois lados", () => {
    const remotaMaisNova = mesclarIndices(
      [sala("AAAA-AAAA", "mercado", 10)],
      [sala("AAAA-AAAA", "mercado novo", 20)],
    );
    expect(remotaMaisNova[0].rotulo).toBe("mercado novo");

    const localMaisNovo = mesclarIndices(
      [sala("AAAA-AAAA", "contas", 30)],
      [sala("AAAA-AAAA", "mercado", 20)],
    );
    expect(localMaisNovo[0].rotulo).toBe("contas");
  });

  it("no empate o local vence (renomeio offline ainda não enviado)", () => {
    const mesclado = mesclarIndices(
      [sala("AAAA-AAAA", "contas", 20)],
      [sala("AAAA-AAAA", "mercado", 20)],
    );

    expect(mesclado[0].rotulo).toBe("contas");
  });
});
