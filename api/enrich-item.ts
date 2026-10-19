import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";

const GEMINI_MODEL = "models/gemini-2.0-flash";

const SYSTEM_INSTRUCTION =
  "Você é um resolvedor estrito de tokens. Sua saída deve conter única e exclusivamente o objeto JSON estipulado no schema, sem espaços desnecessários, sem markdown, sem comentários, sem explicações e sem qualquer texto fora do array de resultados.";

// Contrato de SAÍDA do Gemini. Os nomes dos campos devem casar exatamente com
// `ResultadoDeEnriquecimentoDoGemini` em `src/services/semantico/enriquecimento/tiposDoGemini.ts`
// (wire contract JSON com o cliente). Traduzidos para PT-BR na fase 4.
const RESPONSE_SCHEMA = {
  type: SchemaType.ARRAY,
  items: {
    type: SchemaType.OBJECT,
    properties: {
      fingerprintCanonico: { type: SchemaType.STRING },
      nomeDeExibicao: { type: SchemaType.STRING },
      idCategoria: { type: SchemaType.STRING },
      rotuloCategoria: { type: SchemaType.STRING },
      confianca: { type: SchemaType.NUMBER },
      justificativa: { type: SchemaType.STRING },
    },
    required: [
      "fingerprintCanonico",
      "nomeDeExibicao",
      "idCategoria",
      "rotuloCategoria",
      "confianca",
    ],
  },
};

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "GEMINI_API_KEY not configured" });
    return;
  }

  const { prompt, history } = req.body ?? {};

  if (!prompt || typeof prompt !== "string") {
    res.status(400).json({ error: "prompt is required" });
    return;
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: GEMINI_MODEL,
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA,
      },
      systemInstruction: SYSTEM_INSTRUCTION,
    });

    const chat = model.startChat({ history: history ?? [] });
    const result = await chat.sendMessage(prompt);
    const text = result.response.text();

    const parsed = JSON.parse(text);

    res.status(200).json({ data: parsed });
  } catch (err) {
    const status =
      err instanceof Error && err.message?.includes("429") ? 429 : 500;
    res.status(status).json({
      error: "enrichment failed",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}
