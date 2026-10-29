import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { buscarHtmlDaNfce } from "@/servicos/nfce/consultaDaNfce";
import type { DadosDaNfce, ResultadoDaConsultaDaNfce } from "@/servicos/nfce/tipos";

const CHAVE_DE_ACESSO = "35211012345678900112000123456789123456789012";
const URL_DA_NOTA = `https://www.nfce.fazenda.sp.gov.br/consultaNfce?p=${CHAVE_DE_ACESSO}`;

const DADOS: DadosDaNfce = {
  accessKey: CHAVE_DE_ACESSO,
  state: "SP",
  stateName: "São Paulo",
  url: URL_DA_NOTA,
  raw: URL_DA_NOTA,
};

// O parser é mockado; o serviço só exige que o HTML passe de 200 caracteres.
const HTML_DA_NOTA = `<table><tr><td>ARROZ 5KG</td><td>1</td><td>5,00</td></tr></table>`.padEnd(
  300,
  " ",
);

const mockAnalisar = vi.hoisted(() => vi.fn());
const mockConverter = vi.hoisted(() => vi.fn());
const mockRegistrarTempo = vi.hoisted(() => vi.fn());
const mockRegistrarAnalise = vi.hoisted(() => vi.fn());
const mockRegistrarDegradacao = vi.hoisted(() => vi.fn());

vi.mock("@/servicos/nfce/analisarHtmlDaNfce", () => ({ analisarItensDaNfce: mockAnalisar }));
vi.mock("@/servicos/nfce/converterItensDaNfce", () => ({ converterItensDaNfce: mockConverter }));
vi.mock("@/servicos/nfce/observabilidade", () => ({
  registrarTempoDaConsultaDaNfce: mockRegistrarTempo,
  registrarResultadoDaAnaliseDaNfce: mockRegistrarAnalise,
}));
vi.mock("@/utilitarios/registroDeDegradacao", () => ({
  registrarDegradacao: mockRegistrarDegradacao,
}));

type ResultadoComSucesso = Extract<ResultadoDaConsultaDaNfce, { kind: "success" }>;
type ResultadoComErro = Extract<ResultadoDaConsultaDaNfce, { kind: "error" }>;

function exigirSucesso(resultado: ResultadoDaConsultaDaNfce): ResultadoComSucesso {
  if (resultado.kind !== "success") {
    throw new Error(`esperava sucesso, veio "${resultado.kind}": ${resultado.error ?? ""}`);
  }
  return resultado;
}

function exigirErro(resultado: ResultadoDaConsultaDaNfce): ResultadoComErro {
  if (resultado.kind !== "error") {
    throw new Error(`esperava erro, veio "${resultado.kind}"`);
  }
  return resultado;
}

/** Texto que o usuário veria — vazio no sucesso. */
function mensagemDoResultado(resultado: ResultadoDaConsultaDaNfce): string {
  return resultado.kind === "success" ? "" : (resultado.error ?? "");
}

/** Substitui o `fetch` global e devolve o espião, para inspecionar o que foi enviado. */
function mockarFetch(responder: (url: string, opcoes: RequestInit) => Promise<Response>) {
  const espiado = vi.fn(responder);
  vi.stubGlobal("fetch", espiado);
  return espiado;
}

/** Resposta de erro da Function (JSON com `code` + `error` em inglês). */
function respostaDeErro(codigo: string, mensagem = "SEFAZ returned a proxy error"): Response {
  return new Response(JSON.stringify({ code: codigo, error: mensagem }), { status: 502 });
}

const CODIGOS_TRADUZIDOS: Array<[string, string]> = [
  ["invalid-argument", "QR Code NFC-e inválido"],
  ["unavailable", "temporariamente indisponível"],
  ["deadline-exceeded", "não respondeu a tempo"],
  ["not-found", "não encontrada na SEFAZ"],
  ["out-of-range", "muito extensos"],
  ["ssrf-blocked", "não aponta para um portal da SEFAZ"],
  ["redirect-blocked", "redirecionou a consulta"],
  ["sefaz-http-error", "recusou a consulta da nota"],
  ["empty-response", "resposta vazia"],
  ["dns-error", "localizar o site da SEFAZ"],
  ["connection-refused", "recusou a conexão"],
  ["connection-reset", "conexão com a SEFAZ foi interrompida"],
  ["method-not-allowed", "recusada pelo servidor da NFC-e"],
  ["internal", "Não foi possível concluir a consulta agora"],
];

beforeEach(() => {
  vi.unstubAllGlobals();
  mockAnalisar.mockReturnValue({
    items: [{ name: "ARROZ", qty: 1, price: 5, totalPrice: 5 }],
    estrategia: "columnar",
    totalValue: 5,
  });
  mockConverter.mockResolvedValue([
    { name: "ARROZ", qty: 1, categoryId: "outros", price: 5, totalPrice: 5 },
  ]);
  mockRegistrarTempo.mockClear();
  mockRegistrarAnalise.mockClear();
  mockRegistrarDegradacao.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("buscarHtmlDaNfce", () => {
  it("devolve os itens e envia ao fetch um sinal de tempo esgotado", async () => {
    let opcoesDoFetch: RequestInit | undefined;
    mockarFetch(async (_url, opcoes) => {
      opcoesDoFetch = opcoes;
      return new Response(JSON.stringify({ html: HTML_DA_NOTA }), { status: 200 });
    });

    const resultado = exigirSucesso(await buscarHtmlDaNfce(DADOS));

    expect(resultado.items).toHaveLength(1);
    expect(resultado.accessKey).toBe(CHAVE_DE_ACESSO);
    expect(resultado.totalValue).toBe(5);
    expect(opcoesDoFetch?.signal).toBeInstanceOf(AbortSignal);
    expect(mockRegistrarTempo).toHaveBeenCalledWith(DADOS.url, expect.any(Number), "success");
  });

  it("traduz o `TimeoutError` do aborto em mensagem amigável e métrica de timeout", async () => {
    mockarFetch(() => Promise.reject(new DOMException("Tempo esgotado", "TimeoutError")));

    const resultado = exigirErro(await buscarHtmlDaNfce(DADOS));

    expect(resultado.error).toContain("não respondeu a tempo");
    expect(mockRegistrarTempo).toHaveBeenCalledWith(DADOS.url, expect.any(Number), "timeout");
  });

  it("trata o `AbortError` do polyfill como o mesmo tempo esgotado", async () => {
    mockarFetch(() => Promise.reject(new DOMException("Operação abortada", "AbortError")));

    const resultado = exigirErro(await buscarHtmlDaNfce(DADOS));

    expect(resultado.error).toContain("não respondeu a tempo");
    expect(mockRegistrarTempo).toHaveBeenCalledWith(DADOS.url, expect.any(Number), "timeout");
  });

  it("trata o 504 do Vercel (página HTML, sem JSON) como tempo esgotado do servidor", async () => {
    mockarFetch(
      async () => new Response("<!DOCTYPE html><html>504 Gateway Timeout</html>", { status: 504 }),
    );

    const resultado = exigirErro(await buscarHtmlDaNfce(DADOS));

    expect(resultado.error).toContain("tempo");
  });

  it("registra degradação (e não log cru) quando o fetch falha por conexão", async () => {
    mockarFetch(() => Promise.reject(new TypeError("Failed to fetch")));

    const resultado = exigirErro(await buscarHtmlDaNfce(DADOS));

    expect(resultado.error).toContain("Erro de conexão");
    expect(mockRegistrarTempo).toHaveBeenCalledWith(DADOS.url, expect.any(Number), "error");
    expect(mockRegistrarDegradacao).toHaveBeenCalledWith(
      expect.objectContaining({ modulo: "ConsultaDaNfce" }),
    );
  });

  it("devolve `unavailable` para o código `internal` do servidor", async () => {
    mockarFetch(async () => respostaDeErro("internal"));

    const resultado = await buscarHtmlDaNfce(DADOS);

    expect(resultado.kind).toBe("unavailable");
    expect(mensagemDoResultado(resultado)).toContain("Tente novamente mais tarde");
  });

  describe("tradução dos códigos do protocolo (Q3 do §11)", () => {
    it.each(CODIGOS_TRADUZIDOS)("traduz o código %s para português", async (codigo, trecho) => {
      mockarFetch(async () => respostaDeErro(codigo));

      const resultado = await buscarHtmlDaNfce(DADOS);

      const mensagem = mensagemDoResultado(resultado);
      expect(mensagem).toContain(trecho);
      // A mensagem em inglês da Function nunca chega ao usuário.
      expect(mensagem).not.toContain("SEFAZ returned");
    });

    it("não repassa mensagem crua quando o código é desconhecido", async () => {
      mockarFetch(async () => respostaDeErro("codigo-novo-do-servidor", "SEFAZ exploded"));

      const resultado = exigirErro(await buscarHtmlDaNfce(DADOS));

      expect(resultado.error).toContain("Não foi possível consultar a NFC-e");
      expect(resultado.error).not.toContain("SEFAZ exploded");
      expect(mockRegistrarDegradacao).toHaveBeenCalledWith(
        expect.objectContaining({
          modulo: "ConsultaDaNfce",
          mensagem: expect.stringContaining("codigo-novo-do-servidor"),
        }),
      );
    });

    it("não repassa o corpo cru quando o erro não é JSON nem página HTML", async () => {
      mockarFetch(async () => new Response("erro inesperado do proxy", { status: 500 }));

      const resultado = exigirErro(await buscarHtmlDaNfce(DADOS));

      expect(resultado.error).not.toContain("erro inesperado do proxy");
      expect(resultado.error).toContain("servidor da NFC-e respondeu com um erro");
      expect(mockRegistrarDegradacao).toHaveBeenCalled();
    });
  });
});
