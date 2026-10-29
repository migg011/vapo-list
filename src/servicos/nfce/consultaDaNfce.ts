import { analisarItensDaNfce } from "./analisarHtmlDaNfce";
import { converterItensDaNfce } from "./converterItensDaNfce";
import type { ResultadoDaConsultaDaNfce, DadosDaNfce, ResultadoDaAnalise } from "./tipos";
import { ENDPOINT_DA_API } from "./constantes";
import { registrarTempoDaConsultaDaNfce, registrarResultadoDaAnaliseDaNfce } from "./observabilidade";

// Espera máxima da consulta: precisa ficar abaixo do teto de 30s da Vercel
// Function (maxDuration) para a interface não travar esperando o servidor.
const ESPERA_MAXIMA_DA_CONSULTA_MS = 25_000;

/** Mensagem única do tempo esgotado — o mesmo texto vale no cliente e no servidor. */
const MENSAGEM_DE_TEMPO_ESGOTADO = "SEFAZ não respondeu a tempo. Verifique sua conexão.";

/** `AbortSignal.timeout` aborta com `TimeoutError`; o polyfill do jsdom usa `AbortError`. */
function ehTempoEsgotado(erro: unknown): boolean {
  return (
    erro instanceof DOMException && (erro.name === "TimeoutError" || erro.name === "AbortError")
  );
}

export async function buscarHtmlDaNfce(data: DadosDaNfce): Promise<ResultadoDaConsultaDaNfce> {
  const startTime = Date.now();
  try {
    const resposta = await fetch(ENDPOINT_DA_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: data.url }),
      signal: AbortSignal.timeout(ESPERA_MAXIMA_DA_CONSULTA_MS),
    });

    const rawText = await resposta.text();

    if (!resposta.ok) {
      let parsed: { error?: string; code?: string } = {};
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // O servidor retornou um erro fora do JSON (ex.: página HTML 500/504 do Vercel)
        if (rawText.startsWith("<!DOCTYPE") || rawText.startsWith("<html")) {
          const statusText = resposta.status === 504
            ? "Servidor não respondeu a tempo (timeout)."
            : resposta.status >= 500
              ? "Erro interno no servidor."
              : `Erro HTTP ${resposta.status}.`;
          registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
          return { kind: "error", error: statusText };
        }
        registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
        return { kind: "error", error: `Erro HTTP ${resposta.status}: ${rawText.slice(0, 200)}` };
      }

      const code = parsed.code ?? "unknown";
      const msg = parsed.error ?? "Erro desconhecido ao consultar NFC-e";
      registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");

      switch (code) {
        case "invalid-argument":
          return { kind: "error", error: "QR Code NFC-e inválido" };
        case "unavailable":
          return {
            kind: "error",
            error: "SEFAZ temporariamente indisponível. Tente novamente mais tarde.",
          };
        case "deadline-exceeded":
          registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "timeout");
          return { kind: "error", error: MENSAGEM_DE_TEMPO_ESGOTADO };
        case "not-found":
          return {
            kind: "error",
            error: "Nota fiscal não encontrada na SEFAZ",
          };
        case "out-of-range":
          return {
            kind: "error",
            error: "Dados da NFC-e muito extensos",
          };
        case "internal":
          return { kind: "unavailable", error: msg };
        default:
          return { kind: "error", error: msg };
      }
    }

    let result: { html?: string } = {};
    try {
      result = JSON.parse(rawText);
    } catch {
      registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
      return {
        kind: "error",
        error: "Servidor retornou resposta inválida. Tente novamente.",
      };
    }

    const html = result.html ?? "";

    if (!html || html.length < 200) {
      registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
      return {
        kind: "error",
        error: "Resposta da SEFAZ vazia ou incompleta",
      };
    }

    const parseResult: ResultadoDaAnalise = analisarItensDaNfce(html);
    registrarResultadoDaAnaliseDaNfce(
      parseResult.items.length,
      parseResult.estrategia ?? "none",
      html.length,
    );

    if (parseResult.items.length === 0) {
      registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
      const hasTable = /<table[\s>]/i.test(html);
      const hasCaptcha = /captcha|recaptcha|verificação/i.test(html);
      const hasIframe = /<iframe[\s>]/i.test(html);
      const detail = hasCaptcha
        ? "A SEFAZ exige verificação manual (CAPTCHA)."
        : hasIframe
          ? "A SEFAZ entregou a nota dentro de um iframe."
          : hasTable
            ? "A SEFAZ retornou tabelas, mas o formato não foi reconhecido."
            : "A SEFAZ retornou HTML sem tabelas de produtos.";
      return {
        kind: "error",
        error: `Nenhum produto encontrado na NFC-e. ${detail}`,
      };
    }

    const items = await converterItensDaNfce(parseResult.items);

    if (items.length === 0) {
      registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
      return {
        kind: "error",
        error: "Nenhum produto válido pôde ser extraído da NFC-e.",
      };
    }

    registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "success");
    return { kind: "success", items, totalValue: parseResult.totalValue, accessKey: data.accessKey };
  } catch (err: unknown) {
    // Tempo esgotado no cliente: o fetch foi abortado (AbortSignal.timeout).
    if (ehTempoEsgotado(err)) {
      registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "timeout");
      return { kind: "error", error: MENSAGEM_DE_TEMPO_ESGOTADO };
    }
    registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
    console.error("[nfceLookup] Fetch error:", {
      name: err instanceof Error ? err.name : typeof err,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack?.split("\n").slice(0, 3).join("\n") : undefined,
    });
    return {
      kind: "error",
      error: "Erro de conexão ao consultar NFC-e. Verifique sua internet e tente novamente.",
    };
  }
}
