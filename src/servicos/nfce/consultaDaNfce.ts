import { analisarItensDaNfce } from "./analisarHtmlDaNfce";
import { converterItensDaNfce } from "./converterItensDaNfce";
import type { ResultadoDaConsultaDaNfce, DadosDaNfce, ResultadoDaAnalise } from "./tipos";
import { ENDPOINT_DA_API } from "./constantes";
import { registrarTempoDaConsultaDaNfce, registrarResultadoDaAnaliseDaNfce } from "./observabilidade";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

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

const MENSAGEM_DE_ERRO_DESCONHECIDO = "Não foi possível consultar a NFC-e. Tente novamente.";
const MENSAGEM_DE_ERRO_HTTP = "O servidor da NFC-e respondeu com um erro. Tente novamente.";

interface RespostaConhecidaDaApi {
  resultado: ResultadoDaConsultaDaNfce;
  contaComoTempoEsgotado?: boolean;
}

/**
 * Tradução dos `code` do protocolo (`api/lookup-nfce`) para o texto que o
 * usuário lê. Os códigos em si não mudam — são contrato com a Function (§8.3);
 * a mensagem em inglês que vem junto nunca é repassada.
 */
const RESPOSTAS_CONHECIDAS_DA_API: Record<string, RespostaConhecidaDaApi> = {
  "invalid-argument": { resultado: { kind: "error", error: "QR Code NFC-e inválido" } },
  unavailable: {
    resultado: {
      kind: "error",
      error: "SEFAZ temporariamente indisponível. Tente novamente mais tarde.",
    },
  },
  "deadline-exceeded": {
    resultado: { kind: "error", error: MENSAGEM_DE_TEMPO_ESGOTADO },
    contaComoTempoEsgotado: true,
  },
  "not-found": { resultado: { kind: "error", error: "Nota fiscal não encontrada na SEFAZ" } },
  "out-of-range": { resultado: { kind: "error", error: "Dados da NFC-e muito extensos" } },
  "ssrf-blocked": {
    resultado: { kind: "error", error: "Este QR Code não aponta para um portal da SEFAZ" },
  },
  "redirect-blocked": {
    resultado: {
      kind: "error",
      error: "A SEFAZ redirecionou a consulta para um endereço não permitido.",
    },
  },
  "sefaz-http-error": {
    resultado: {
      kind: "error",
      error: "A SEFAZ recusou a consulta da nota. Tente novamente mais tarde.",
    },
  },
  "empty-response": {
    resultado: { kind: "error", error: "A SEFAZ devolveu uma resposta vazia. Tente novamente." },
  },
  "dns-error": {
    resultado: {
      kind: "error",
      error: "Não foi possível localizar o site da SEFAZ. Verifique sua conexão.",
    },
  },
  "connection-refused": {
    resultado: { kind: "error", error: "A SEFAZ recusou a conexão. Tente novamente mais tarde." },
  },
  "connection-reset": {
    resultado: {
      kind: "error",
      error: "A conexão com a SEFAZ foi interrompida. Tente novamente.",
    },
  },
  "method-not-allowed": {
    resultado: { kind: "error", error: "Consulta recusada pelo servidor da NFC-e." },
  },
  internal: {
    resultado: {
      kind: "unavailable",
      error: "Não foi possível concluir a consulta agora. Tente novamente mais tarde.",
    },
  },
};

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
        registrarDegradacao({
          modulo: "ConsultaDaNfce",
          mensagem: `Resposta HTTP ${resposta.status} fora do JSON`,
          causa: rawText.slice(0, 200),
        });
        return { kind: "error", error: MENSAGEM_DE_ERRO_HTTP };
      }

      const codigoDoErro = parsed.code ?? "desconhecido";
      const mensagemDoServidor = parsed.error ?? "";
      registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");

      const respostaConhecida = RESPOSTAS_CONHECIDAS_DA_API[codigoDoErro];
      if (respostaConhecida) {
        if (respostaConhecida.contaComoTempoEsgotado) {
          registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "timeout");
        }
        return respostaConhecida.resultado;
      }

      registrarDegradacao({
        modulo: "ConsultaDaNfce",
        mensagem: `Código de erro não mapeado vindo da API: ${codigoDoErro}`,
        causa: mensagemDoServidor === "" ? undefined : mensagemDoServidor,
      });
      return { kind: "error", error: MENSAGEM_DE_ERRO_DESCONHECIDO };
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
    return {
      kind: "success",
      items,
      totalValue: parseResult.totalValue,
      accessKey: data.accessKey,
      ...(parseResult.nomeDaLoja ? { nomeDaLoja: parseResult.nomeDaLoja } : {}),
      ...(parseResult.dataDeEmissao ? { dataDeEmissao: parseResult.dataDeEmissao } : {}),
    };
  } catch (err: unknown) {
    // Tempo esgotado no cliente: o fetch foi abortado (AbortSignal.timeout).
    if (ehTempoEsgotado(err)) {
      registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "timeout");
      return { kind: "error", error: MENSAGEM_DE_TEMPO_ESGOTADO };
    }
    registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
    registrarTempoDaConsultaDaNfce(data.url, Date.now() - startTime, "error");
    registrarDegradacao({
      modulo: "ConsultaDaNfce",
      mensagem: "Falha de rede ao consultar a NFC-e",
      causa: err,
    });
    return {
      kind: "error",
      error: "Erro de conexão ao consultar NFC-e. Verifique sua internet e tente novamente.",
    };
  }
}
