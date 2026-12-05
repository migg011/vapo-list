import { describe, expect, it } from "vitest";
import type { ItemDoHistorico } from "@/tipos";
import { chaveDoApelido } from "@/servicos/salas/chaveDoApelido";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import { compararPlanejadoComComprado } from "../compararPlanejadoComComprado";

function item(name: string, campos: Partial<ItemDoHistorico> = {}): ItemDoHistorico {
  return { id: name, name, qty: 1, categoryId: "mercearia", status: "pending", ...campos };
}

describe("planejado × comprado", () => {
  it.each([
    ["Escova Dental", "ESC DENT COLGATE ZIG ZAG CARVAO 16FH 4UN"],
    ["Creme Dental", "CR DENT COLGATE MPA 180GR"],
    ["Macarrao", "MAC PARAF SEMOLA D BENTA 500G"],
    ["Queijo", "QJ MUSSARELA ITALAC FAT KG"],
    ["Presunto", "PRES PERU PERD FAT KG"],
    ["Linguica", "LING FGO AURORA EMB KG"],
    ["Margarina", "MARGAR DELINE C S 250G PO"],
    ["Descolorante", "DESCOLOR MARCIA CAMOMILA 50G"],
    ["Bolacha", "BISC TORTINI MORANGO 90G"],
    ["Ovo", "OVOS BCO GRANJA VITORIA GD 30UN"],
    ["Escova De Dente", "Escova Dental Colgate 4 un"],
  ])("reconhece o tipo fiscal %s sem alterar a descrição %s", (planejado, comprado) => {
    const original = Object.freeze(item(planejado, { qty: 3, price: 9 }));
    const fiscal = Object.freeze(item(comprado, { qty: .75, totalPrice: 5.13 }));
    const resultado = compararPlanejadoComComprado({ planejados: [original], comprados: [fiscal] });
    expect(resultado.linhas[0]).toMatchObject({ situacao: "conferir", comprado: fiscal, planejados: [original] });
    expect(fiscal.name).toBe(comprado);
    expect(original).toMatchObject({ name: planejado, qty: 3, price: 9 });
    expect(resultado.gastoAConferir).toBe(5.13);
  });

  it.each([
    ["Tomate", "TOM SALADA KG"],
    ["Azeite", "AZ OLIVA EXTRA VIRGEM"],
    ["Bicarbonato", "BIC SODIO 100G"],
    ["Creme de leite", "CR LEITE ELEGE LEVIS"],
    ["Empanado", "EMP FRANGO 1KG"],
    ["Tambaqui", "FILÉ DE TAMBARQUI KG"],
  ])("reconhece o cupom abreviado de %s em %s", (planejado, comprado) => {
    const resultado = compararPlanejadoComComprado({ planejados: [item(planejado)], comprados: [item(comprado)] });
    expect(resultado.linhas[0].situacao).toBe("conferir");
  });

  it.each([
    ["Frango", "PEITO DE FRANGO SEARA KG"],
    ["Tambaqui", "FILÉ DE TAMBARQUI KG"],
  ])("reconhece o produto depois do corte em %s × %s", (planejado, comprado) => {
    const resultado = compararPlanejadoComComprado({ planejados: [item(planejado)], comprados: [item(comprado)] });
    expect(resultado.linhas[0].situacao).toBe("conferir");
  });

  it("não usa o produto do recheio quando o tipo do início já decide", () => {
    const resultado = compararPlanejadoComComprado({
      planejados: [item("Morango")],
      comprados: [item("BISCOITO RECHEADO MORANGO 90G")],
    });
    expect(resultado.linhas[0].situacao).toBe("semCorrespondencia");
  });

  it.each([
    ["Macarrao", "MAC FUJI 1 KG"],
    ["Sabao", "SAB PALM NAT KARITE 85G"],
    ["Frango", "LING FGO AURORA EMB KG"],
    ["Cha Camomila", "DESCOLOR MARCIA CAMOMILA 50G"],
    ["Leite Italac", "QJ MUSSARELA ITALAC FAT KG"],
  ])("não usa a abreviação ambígua ou o ingrediente de %s para %s", (planejado, comprado) => {
    const resultado = compararPlanejadoComComprado({ planejados: [item(planejado)], comprados: [item(comprado)] });
    expect(resultado.linhas[0].situacao).toBe("semCorrespondencia");
  });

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

  describe("apelidos aprendidos na conferência", () => {
    const FISCAL = "BISC CHOC 180G";

    function apelidosCom(
      nomeFiscal: string,
      nomePlanejado: string,
    ): MapaDeApelidos {
      const chave = chaveDoApelido(nomeFiscal);
      if (!chave) throw new Error("O nome fiscal do teste deveria gerar uma chave.");
      return {
        [chave]: {
          chaveFiscal: chave,
          rotuloFiscal: nomeFiscal,
          nomePlanejado,
          confirmadoEm: 1,
          origem: "manual",
        },
      };
    }

    it("antes de aprender, o mesmo par cai em conferir", () => {
      const resultado = compararPlanejadoComComprado({
        planejados: [item("biscoito")],
        comprados: [item(FISCAL)],
      });
      expect(resultado.linhas[0].situacao).toBe("conferir");
      expect(resultado.linhas[0].aprendido).toBeUndefined();
    });

    it("depois de aprendido, casa confirmado sem passar por conferir", () => {
      const resultado = compararPlanejadoComComprado({
        planejados: [item("biscoito"), item("Leite")],
        comprados: [item(FISCAL, { totalPrice: 7.5 })],
        apelidos: apelidosCom(FISCAL, "biscoito"),
      });
      expect(resultado.linhas[0]).toMatchObject({
        situacao: "confirmado", aprendido: true, planejados: [{ name: "biscoito" }],
      });
      expect(resultado.gastoConfirmado).toBe(7.5);
      expect(resultado.gastoAConferir).toBe(0);
    });

    it("o apelido vence a heurística de tipo", () => {
      const resultado = compararPlanejadoComComprado({
        planejados: [item("bolacha"), item("biscoito")],
        comprados: [item(FISCAL)],
        apelidos: apelidosCom(FISCAL, "bolacha"),
      });
      expect(resultado.linhas[0]).toMatchObject({
        situacao: "confirmado", aprendido: true, planejados: [{ name: "bolacha" }],
      });
    });

    it("mantém a confirmação desta nota à frente do apelido, para continuar desfazível", () => {
      const comprado = item(FISCAL);
      const resultado = compararPlanejadoComComprado({
        planejados: [item("bolacha"), item("biscoito")],
        comprados: [comprado],
        correspondencias: { [comprado.id]: "biscoito" },
        apelidos: apelidosCom(FISCAL, "bolacha"),
      });
      expect(resultado.linhas[0]).toMatchObject({
        situacao: "confirmado", planejados: [{ name: "biscoito" }],
      });
      expect(resultado.linhas[0].aprendido).toBeUndefined();
    });

    it("apelido órfão não casa nada e devolve a conferência normal", () => {
      const resultado = compararPlanejadoComComprado({
        planejados: [item("biscoito")],
        comprados: [item(FISCAL)],
        apelidos: apelidosCom(FISCAL, "biscoito que não existe mais"),
      });
      expect(resultado.linhas[0].situacao).toBe("conferir");
      expect(resultado.linhas[0].aprendido).toBeUndefined();
    });

    it("sabão × sabonete não casa nem com apelido de outro produto na sala", () => {
      const apelidos = apelidosCom(FISCAL, "biscoito");
      const resultado = compararPlanejadoComComprado({
        planejados: [item("sabão"), item("biscoito")],
        comprados: [item("SABONETE DOVE 90G")],
        apelidos,
      });
      expect(resultado.linhas[0].situacao).toBe("semCorrespondencia");
    });

    it("não altera nenhum valor financeiro dos itens ao aprender", () => {
      const planejado = Object.freeze(item("biscoito", { qty: 2, price: 4 }));
      const comprado = Object.freeze(item(FISCAL, { qty: .75, price: 10, totalPrice: 7.5 }));
      compararPlanejadoComComprado({
        planejados: [planejado], comprados: [comprado], apelidos: apelidosCom(FISCAL, "biscoito"),
      });
      expect(planejado).toMatchObject({ name: "biscoito", qty: 2, price: 4 });
      expect(comprado).toMatchObject({ qty: .75, price: 10, totalPrice: 7.5 });
    });
  });
});
