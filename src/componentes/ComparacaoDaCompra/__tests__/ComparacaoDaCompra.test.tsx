import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ComparacaoDaCompra } from "../ComparacaoDaCompra";
import { chaveDoApelido } from "@/servicos/salas/chaveDoApelido";
import type { ItemDoHistorico } from "@/tipos";

const PLANEJADO: ItemDoHistorico = {
  id: "p1", name: "Leite", qty: 2, status: "pending", categoryId: "laticinios",
};

const CHAVE_DO_APELIDO = chaveDoApelido("BISC CHOC 180G");
if (!CHAVE_DO_APELIDO) throw new Error("O produto fiscal do teste precisa de uma chave.");

const APELIDO_EXEMPLO = {
  [CHAVE_DO_APELIDO]: {
    chaveFiscal: CHAVE_DO_APELIDO, rotuloFiscal: "BISC CHOC 180G",
    nomePlanejado: "biscoito", confirmadoEm: 1, origem: "manual" as const,
  },
};

describe("comparação da compra na interface", () => {
  it("mostra o biscoito sabor leite sem sugerir o leite planejado e mantém sua quantidade", () => {
    render(<ComparacaoDaCompra planejados={[PLANEJADO]} comprados={[
      { ...PLANEJADO, id: "b1", name: "Biscoito Marca Alfa Sabor Leite 250 g", qty: 1, totalPrice: 3.75, status: "bought" },
    ]} />);
    expect(screen.queryByText(/A conferir ·/)).not.toBeInTheDocument();
    expect(screen.getByText("Comprados sem correspondência · 1")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Na lista, sem compra confirmada" }))
      .getByText("Leite · Qtd. 2")).toBeInTheDocument();
    expect(screen.getByText(/As sugestões exigem o mesmo tipo de produto/)).toBeInTheDocument();
    expect(PLANEJADO.qty).toBe(2);
  });

  it("mostra a descrição fiscal como uma correspondência a conferir e preserva a quantidade planejada", () => {
    render(<ComparacaoDaCompra planejados={[PLANEJADO]} comprados={[
      { ...PLANEJADO, id: "c1", name: "Leite Tirol 1 l", qty: 1, totalPrice: 5, status: "bought" },
    ]} />);
    expect(screen.getByText("A conferir · 1")).toBeInTheDocument();
    expect(screen.getByText("Na lista · Leite · Qtd. 2")).toBeInTheDocument();
    expect(screen.getByText("Na lista, sem compra confirmada · 1")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "A conferir" })).getByText("Leite Tirol 1 l")).toBeInTheDocument();
  });

  it("explica a ausência de planejamento em uma nota antiga", () => {
    render(<ComparacaoDaCompra comprados={[PLANEJADO]} />);
    expect(screen.getByText("A lista anterior à leitura desta nota não está disponível para comparação.")).toBeInTheDocument();
    expect(screen.queryByText("Comprados sem correspondência · 1")).not.toBeInTheDocument();
  });

  it("distingue uma lista vazia de um planejamento ausente", () => {
    render(<ComparacaoDaCompra planejados={[]} comprados={[PLANEJADO]} />);
    expect(screen.getByText("A lista estava vazia quando esta nota foi processada.")).toBeInTheDocument();
    expect(screen.getByText("Comprados sem correspondência · 1")).toBeInTheDocument();
  });

  it("permite confirmar e desfazer sem alterar o item planejado", () => {
    const comprado = { ...PLANEJADO, id: "c1", name: "Leite Marca Alfa 1 l", status: "bought" as const };
    const aoAlterarCorrespondencia = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<ComparacaoDaCompra
      planejados={[PLANEJADO]}
      comprados={[comprado]}
      aoAlterarCorrespondencia={aoAlterarCorrespondencia}
    />);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar este item" }));
    expect(aoAlterarCorrespondencia).toHaveBeenCalledWith({
      idDoComprado: "c1", idDoPlanejado: "p1", idAnterior: null,
    });

    rerender(<ComparacaoDaCompra
      planejados={[PLANEJADO]}
      comprados={[comprado]}
      correspondencias={{ c1: "p1" }}
      aoAlterarCorrespondencia={aoAlterarCorrespondencia}
    />);
    expect(screen.getByText("Confirmados · 1")).toBeInTheDocument();
    expect(screen.queryByText("Na lista, sem compra confirmada · 1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    expect(aoAlterarCorrespondencia).toHaveBeenLastCalledWith({
      idDoComprado: "c1", idDoPlanejado: null, idAnterior: "p1",
    });
    expect(PLANEJADO).toMatchObject({ qty: 2, status: "pending" });
  });

  describe("aprendizado (US-27/US-28)", () => {
    const PLANEJADO_APRENDIDO = { ...PLANEJADO, name: "biscoito" };
    const COMPRADO_APRENDIDO = { ...PLANEJADO, id: "a1", name: "BISC CHOC 180G", status: "bought" as const, totalPrice: 5 };

    it("mostra botão 'Esquecer este aprendizado' na linha confirmada por apelido", () => {
      const aoEsquecerApelido = vi.fn().mockResolvedValue(undefined);
      render(<ComparacaoDaCompra
        planejados={[PLANEJADO_APRENDIDO]}
        comprados={[COMPRADO_APRENDIDO]}
        apelidos={APELIDO_EXEMPLO}
        aoEsquecerApelido={aoEsquecerApelido}
      />);
      expect(screen.getByText("Confirmados · 1")).toBeInTheDocument();
      fireEvent.click(screen.getByText("Confirmados · 1"));
      const botaoEsquecer = screen.getByRole("button", { name: "Esquecer este aprendizado" });
      expect(botaoEsquecer).toBeInTheDocument();
    });

    it("chama aoEsquecerApelido com a chaveFiscal ao clicar em 'Esquecer este aprendizado'", () => {
      const aoEsquecerApelido = vi.fn().mockResolvedValue(undefined);
      render(<ComparacaoDaCompra
        planejados={[PLANEJADO_APRENDIDO]}
        comprados={[COMPRADO_APRENDIDO]}
        apelidos={APELIDO_EXEMPLO}
        aoEsquecerApelido={aoEsquecerApelido}
      />);
      fireEvent.click(screen.getByText("Confirmados · 1"));
      fireEvent.click(screen.getByRole("button", { name: "Esquecer este aprendizado" }));
      expect(aoEsquecerApelido).toHaveBeenCalledWith(CHAVE_DO_APELIDO);
    });

    it("não mostra botão 'Desfazer' na linha aprendida (não há vínculo da nota para desfazer)", () => {
      const aoAlterarCorrespondencia = vi.fn().mockResolvedValue(undefined);
      render(<ComparacaoDaCompra
        planejados={[PLANEJADO_APRENDIDO]}
        comprados={[COMPRADO_APRENDIDO]}
        apelidos={APELIDO_EXEMPLO}
        aoAlterarCorrespondencia={aoAlterarCorrespondencia}
      />);
      fireEvent.click(screen.getByText("Confirmados · 1"));
      expect(screen.queryByRole("button", { name: "Desfazer" })).not.toBeInTheDocument();
    });

    it("mostra bloco US-28 'O que esta casa aprendeu' quando há apelidos", () => {
      render(<ComparacaoDaCompra
        planejados={[PLANEJADO_APRENDIDO]}
        comprados={[COMPRADO_APRENDIDO]}
        apelidos={APELIDO_EXEMPLO}
      />);
      expect(screen.getByText("O que esta casa aprendeu · 1")).toBeInTheDocument();
      fireEvent.click(screen.getByText("O que esta casa aprendeu · 1"));
      const lista = within(screen.getByRole("list", { name: "O que esta casa aprendeu" }));
      expect(lista.getByText("BISC CHOC 180G")).toBeInTheDocument();
      expect(lista.getByText("biscoito")).toBeInTheDocument();
    });

    it("bloco US-28 tem botão 'Esquecer' por linha", () => {
      const aoEsquecerApelido = vi.fn().mockResolvedValue(undefined);
      render(<ComparacaoDaCompra
        planejados={[PLANEJADO_APRENDIDO]}
        comprados={[COMPRADO_APRENDIDO]}
        apelidos={APELIDO_EXEMPLO}
        aoEsquecerApelido={aoEsquecerApelido}
      />);
      fireEvent.click(screen.getByText("O que esta casa aprendeu · 1"));
      const botaoEsquecerDoBloco = within(screen.getByRole("list", { name: "O que esta casa aprendeu" }))
        .getByRole("button", { name: "Esquecer" });
      expect(botaoEsquecerDoBloco).toBeInTheDocument();
      fireEvent.click(botaoEsquecerDoBloco);
      expect(aoEsquecerApelido).toHaveBeenCalledWith(CHAVE_DO_APELIDO);
    });

    it("não mostra bloco US-28 quando não há apelidos", () => {
      render(<ComparacaoDaCompra
        planejados={[PLANEJADO_APRENDIDO]}
        comprados={[COMPRADO_APRENDIDO]}
        apelidos={{}}
      />);
      expect(screen.queryByText("O que esta casa aprendeu")).not.toBeInTheDocument();
    });

    it("recalcula a conferência ao esquecer sem alterar os valores", () => {
      const { rerender } = render(<ComparacaoDaCompra planejados={[PLANEJADO_APRENDIDO]} comprados={[COMPRADO_APRENDIDO]} apelidos={APELIDO_EXEMPLO} />);
      expect(screen.getByText("Confirmados · 1")).toBeInTheDocument();
      rerender(<ComparacaoDaCompra planejados={[PLANEJADO_APRENDIDO]} comprados={[COMPRADO_APRENDIDO]} apelidos={{}} />);
      expect(screen.getByText("A conferir · 1")).toBeInTheDocument();
      expect(screen.queryByText("Confirmados · 1")).not.toBeInTheDocument();
      expect(COMPRADO_APRENDIDO).toMatchObject({ qty: 2, totalPrice: 5 });
      expect(PLANEJADO_APRENDIDO).toMatchObject({ qty: 2, status: "pending" });
    });

    it("mantém o vínculo da nota desfazível mesmo depois de esquecer o apelido", () => {
      // A confirmação explícita da nota tem prioridade sobre o apelido da casa.
      const propriedades = {
        planejados: [PLANEJADO_APRENDIDO], comprados: [COMPRADO_APRENDIDO],
        correspondencias: { a1: "p1" }, aoAlterarCorrespondencia: vi.fn().mockResolvedValue(undefined),
      };
      const { rerender } = render(<ComparacaoDaCompra {...propriedades} apelidos={APELIDO_EXEMPLO} />);
      fireEvent.click(screen.getByText("Confirmados · 1"));
      expect(screen.getByRole("button", { name: "Desfazer" })).toBeInTheDocument();
      rerender(<ComparacaoDaCompra {...propriedades} apelidos={{}} />);
      fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
      expect(propriedades.aoAlterarCorrespondencia).toHaveBeenCalledWith({ idDoComprado: "a1", idDoPlanejado: null, idAnterior: "p1" });
    });

    it.each([
      ["BISC CHOC 180G", "Encontrados na lista · 1"],
      ["sabão", "Comprados sem correspondência · 1"],
    ])("ao esquecer, retorna ao casamento natural com %s", (nomePlanejado, tituloEsperado) => {
      const planejado = { ...PLANEJADO_APRENDIDO, name: nomePlanejado };
      const apelidos = { [CHAVE_DO_APELIDO]: { ...APELIDO_EXEMPLO[CHAVE_DO_APELIDO], nomePlanejado } };
      const { rerender } = render(<ComparacaoDaCompra planejados={[planejado]} comprados={[COMPRADO_APRENDIDO]} apelidos={apelidos} />);
      expect(screen.getByText("Confirmados · 1")).toBeInTheDocument();
      rerender(<ComparacaoDaCompra planejados={[planejado]} comprados={[COMPRADO_APRENDIDO]} apelidos={{}} />);
      expect(screen.getByText(tituloEsperado)).toBeInTheDocument();
    });
  });
});
