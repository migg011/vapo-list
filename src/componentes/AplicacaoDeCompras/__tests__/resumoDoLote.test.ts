import { describe, it, expect } from "vitest";
import { montarResumoDoLote } from "../resumoDoLote";

describe("montarResumoDoLote", () => {
  it("devolve null quando o lote está vazio — modal fecha sem toast", () => {
    expect(
      montarResumoDoLote({ importados: 0, mesclados: 0, recusados: 0 }),
    ).toBeNull();
  });

  it("usa singular e plural para cada situação", () => {
    const resumo = montarResumoDoLote({ importados: 1, mesclados: 2, recusados: 3 });
    expect(resumo?.texto).toBe(
      "1 item importado, 2 itens mesclados, 3 itens recusados",
    );
    expect(resumo?.tipo).toBe("aviso");
  });

  it("omite as situações com contagem zero", () => {
    const resumo = montarResumoDoLote({ importados: 4, mesclados: 0, recusados: 1 });
    expect(resumo?.texto).toBe("4 itens importados, 1 item recusado");
  });

  it("somente mesclados também vira resumo de sucesso", () => {
    const resumo = montarResumoDoLote({ importados: 0, mesclados: 2, recusados: 0 });
    expect(resumo?.texto).toBe("2 itens mesclados");
    expect(resumo?.tipo).toBe("sucesso");
  });

  it("lote totalmente recusado é aviso com a contagem honesta", () => {
    const resumo = montarResumoDoLote({ importados: 0, mesclados: 0, recusados: 2 });
    expect(resumo?.texto).toBe("2 itens recusados");
    expect(resumo?.tipo).toBe("aviso");
  });
});
