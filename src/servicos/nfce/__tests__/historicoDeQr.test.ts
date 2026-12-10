import { beforeEach, describe, expect, it } from "vitest";
import {
  guardarLeituraPendente,
  lerHistoricoDeQr,
  lerLeituraPendente,
  limparLeituraPendente,
  mesclarHistoricoDeQr,
  registrarQrNoHistorico,
  removerQrDoHistorico,
  type RegistroDeQr,
} from "../historicoDeQr";
import { decodificarQrDePixels, lerQrDeArquivo } from "../lerQrDeImagem";
import type { DadosDaNfce } from "../tipos";

function dados(accessKey: string): DadosDaNfce {
  return {
    accessKey,
    url: `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${accessKey}`,
    state: "AM",
    stateName: "Amazonas",
    raw: accessKey,
  };
}

describe("histórico de QRs", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("guarda o QR lido e o traz de volta mais recente primeiro", () => {
    registrarQrNoHistorico(dados("111"), "camera");
    registrarQrNoHistorico(dados("222"), "galeria");

    expect(lerHistoricoDeQr().map((registro) => registro.dados.accessKey)).toEqual(["222", "111"]);
    expect(lerHistoricoDeQr()[0]?.origem).toBe("galeria");
  });

  it("relêr a mesma chave não duplica — move para a frente", () => {
    registrarQrNoHistorico(dados("111"), "camera");
    registrarQrNoHistorico(dados("222"), "camera");
    registrarQrNoHistorico(dados("111"), "historico");

    const historico = lerHistoricoDeQr();
    expect(historico.map((registro) => registro.dados.accessKey)).toEqual(["111", "222"]);
    expect(historico[0]?.origem).toBe("historico");
  });

  it("remove um registro do histórico", () => {
    registrarQrNoHistorico(dados("111"), "camera");
    registrarQrNoHistorico(dados("222"), "manual");

    const restantes = removerQrDoHistorico("111");

    expect(restantes.map((registro) => registro.dados.accessKey)).toEqual(["222"]);
    expect(lerHistoricoDeQr()).toHaveLength(1);
  });

  it("respeita o limite de registros guardados", () => {
    for (let indice = 0; indice < 15; indice++) {
      registrarQrNoHistorico(dados(`chave-${indice}`), "camera");
    }

    const historico = lerHistoricoDeQr();
    expect(historico).toHaveLength(10);
    expect(historico[0]?.dados.accessKey).toBe("chave-14");
  });
});

describe("mesclarHistoricoDeQr (local + sala)", () => {
  function registro(accessKey: string, lidoEm: number, origem: RegistroDeQr["origem"] = "camera"): RegistroDeQr {
    return { dados: dados(accessKey), lidoEm, origem };
  }

  it("a leitura mais recente de cada chave vence e a ordem é decrescente", () => {
    const local = [registro("111", 100), registro("222", 300)];
    const remoto = [registro("111", 200, "galeria"), registro("333", 250)];

    const mesclado = mesclarHistoricoDeQr(local, remoto);

    expect(mesclado.map((item) => item.dados.accessKey)).toEqual(["222", "333", "111"]);
    expect(mesclado[2]?.origem).toBe("galeria");
  });

  it("respeita o limite de 10 registros", () => {
    const muitos = Array.from({ length: 15 }, (_, indice) => registro(`c${indice}`, indice));

    expect(mesclarHistoricoDeQr(muitos, [])).toHaveLength(10);
  });
});

describe("leitura pendente de retomada", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("guarda e lê a leitura pendente da chave da sala", () => {
    guardarLeituraPendente("compras-preservadas:x:", dados("999"));

    expect(lerLeituraPendente("compras-preservadas:x:")?.accessKey).toBe("999");
  });

  it("limpar remove a leitura pendente", () => {
    guardarLeituraPendente("compras-preservadas:x:", dados("999"));
    limparLeituraPendente("compras-preservadas:x:");

    expect(lerLeituraPendente("compras-preservadas:x:")).toBeNull();
  });

  it("chaves diferentes não se misturam", () => {
    guardarLeituraPendente("sala-a:", dados("111"));

    expect(lerLeituraPendente("sala-b:")).toBeNull();
  });
});

describe("lerQrDeArquivo", () => {
  it("pixels em branco não decodificam QR nenhum", () => {
    const pixels = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    expect(decodificarQrDePixels(pixels, 4, 4)).toBeNull();
  });

  it("arquivo que não é imagem é recusado com mensagem em português", async () => {
    const arquivo = new File(["texto"], "nota.txt", { type: "text/plain" });

    await expect(lerQrDeArquivo(arquivo)).rejects.toThrow("não é uma imagem");
  });
});
