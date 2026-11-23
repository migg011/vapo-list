import { describe, expect, it } from "vitest";
import type { ItemDoHistorico } from "@/tipos";
import { compararPlanejadoComComprado } from "../compararPlanejadoComComprado";

function item(name: string, campos: Partial<ItemDoHistorico> = {}): ItemDoHistorico {
  return { id: name, name, qty: 1, categoryId: "mercearia", status: "pending", ...campos };
}

describe("planejado × comprado", () => {
  it.each([
    ["Leite", "Leite Condensado Moca 395 g"],
    ["Leite", "Leite De Coco Sococo 200 ml"],
    ["Agua Mineral", "Agua Sanitaria Brilux 1 l"],
    ["Agua Mineral", "Agua Oxigenada Alyne 100 ml"],
    ["Escova Dental Colgate", "Escova De Cabelo Colgate"],
    ["Creme De Leite", "Creme Dental Colgate 90 g"],
    ["Papel Higienico", "Papel Toalha Lotus 2 un"],
    ["Papel Toalha", "Papel Aluminio Wyda 1 un"],
    ["Escova", "Escova Dental Colgate"],
    ["Papel", "Papel Higienico Lotus"],
  ])("separa o tipo composto %s de %s", (planejado, comprado) => {
    const resultado = compararPlanejadoComComprado({ planejados: [item(planejado)], comprados: [item(comprado)] });
    expect(resultado.linhas[0].situacao).toBe("semCorrespondencia");
  });

  it.each([
    ["Creme Dental", "Pasta Dental Colgate 90 g"],
    ["Creme De Leite", "Creme Leite Italac 200 g"],
    ["Agua Sanitaria", "Agua Sanit Brilux 1 l"],
  ])("mantém o mesmo tipo composto %s para %s em conferência", (planejado, comprado) => {
    const resultado = compararPlanejadoComComprado({ planejados: [item(planejado)], comprados: [item(comprado)] });
    expect(resultado.linhas[0].situacao).toBe("conferir");
  });

  it.each([
    ["Leite", "Biscoito Trigolino Rosq Leite 300 g"],
    ["Arroz Bco Faccio", "Ovos Bco Granja Vitoria Gd 30 un"],
    ["Detergente Ype", "Sabao Ype Neutro 200 g"],
    ["Suco Morango", "Bala Morango 100 g"],
    ["Integral", "Leite Integral 1 l"],
    ["Ninho", "Leite Ninho 380 g"],
    ["Acme Especial", "Acme Tradicional"],
  ])("não sugere %s para %s apenas por uma palavra compartilhada", (planejado, comprado) => {
    const resultado = compararPlanejadoComComprado({ planejados: [item(planejado)], comprados: [item(comprado)] });
    expect(resultado.linhas[0]).toMatchObject({ situacao: "semCorrespondencia", planejados: [] });
    expect(resultado.semCompraIdentificada).toHaveLength(1);
  });

  it("reconhece o mesmo nome e preserva os dados originais e a autoridade do total da nota", () => {
    const planejados = [Object.freeze(item("ARROZ FACCIO 1KG", { qty: 2, price: 5 }))];
    const comprados = [Object.freeze(item("Arroz Faccio 1 kg", { qty: 1, price: 9, totalPrice: 7, status: "bought" }))];
    const resultado = compararPlanejadoComComprado({ planejados, comprados });
    expect(resultado.linhas[0].situacao).toBe("encontrado");
    expect(resultado.gastoEncontrado).toBe(7);
    expect(planejados[0]).toMatchObject({ qty: 2, price: 5, status: "pending" });
    expect(comprados[0]).toMatchObject({ price: 9, totalPrice: 7 });
  });

  it("mantém a escolha de marca e a lista genérica para conferência", () => {
    const resultado = compararPlanejadoComComprado({
      planejados: [item("Leite")],
      comprados: [item("Leite Italac Integral 1 l"), item("Leite Tirol Desnatado 1 l")],
    });
    expect(resultado.linhas.map((linha) => linha.situacao)).toEqual(["conferir", "conferir"]);
    expect(resultado.semCompraIdentificada).toHaveLength(1);
  });

  it("não confirma como iguais produtos com variante ou medida diferente", () => {
    const resultado = compararPlanejadoComComprado({
      planejados: [item("Leite Tirol Integral 1 l"), item("Detergente Ype 500 ml")],
      comprados: [item("Leite Tirol Desnatado 1 l"), item("Detergente Ype 1 l")],
    });
    expect(resultado.linhas.every((linha) => linha.situacao === "conferir")).toBe(true);
  });

  it("não usa só números ou unidades para inventar uma correspondência", () => {
    const resultado = compararPlanejadoComComprado({
      planejados: [item("Arroz 1 kg"), item("Feijao", { status: "skip" })],
      comprados: [item("Batata 1 kg", { qty: .75, totalPrice: 3 }), item("Feijao", { price: 5 })],
    });
    expect(resultado.linhas.every((linha) => linha.situacao === "semCorrespondencia")).toBe(true);
    expect(resultado.semCompraIdentificada.map((planejado) => planejado.name)).toEqual(["Arroz 1 kg"]);
    expect(resultado.gastoSemCorrespondencia).toBe(8);
  });

  it("não resolve automaticamente nomes duplicados no planejamento", () => {
    const resultado = compararPlanejadoComComprado({
      planejados: [item("Arroz", { id: "a" }), item("Arroz", { id: "b" })],
      comprados: [item("Arroz")],
    });
    expect(resultado.linhas[0]).toMatchObject({ situacao: "conferir", planejados: [{ id: "a" }, { id: "b" }] });
  });

  it("contabiliza todas as linhas da nota com centavos e descontos intactos", () => {
    const resultado = compararPlanejadoComComprado({
      planejados: [item("Arroz"), item("Leite")],
      comprados: [
        item("Arroz", { totalPrice: .1 }), item("Arroz", { totalPrice: .2 }),
        item("Leite Tirol", { totalPrice: 5 }), item("Desconto", { totalPrice: -1 }),
      ],
    });
    expect(resultado.gastoEncontrado).toBe(.3);
    expect(resultado.gastoAConferir).toBe(5);
    expect(resultado.gastoSemCorrespondencia).toBe(-1);
  });
});
