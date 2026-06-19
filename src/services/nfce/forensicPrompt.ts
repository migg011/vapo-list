/**
 * Forensic Normalization Prompt — Gemini 2.0 Flash Integration
 *
 * Prompt mestre para o pipeline de normalização forense de dados fiscais
 * do retalho brasileiro. Projetado para fornecer evidências factuais
 * ao motor de confiança determinística, eliminando autoavaliação subjetiva.
 *
 * Arquitetura de identidade associativa:
 * - Cada rawName é envelopado com deterministicId (SHA-256 do backend)
 * - O Gemini DEVE replicar o deterministicId na resposta
 * - Mapeamento por ID, não por ordem posicional (index)
 *
 * Segurança anti-descarte:
 * - N entrada = N saída (inviolabilidade do tamanho do lote)
 * - Itens corrompidos usam protocolo de falha elegante (nunca omitidos)
 * - Itens com falha são isolados na quarentena (baixa confiança)
 */

import type { BatchPromptInput, GeminiOutputItem } from "./forensicTypes";

/* ──────────────────── System Prompt ──────────────────── */

export const FORENSIC_NORMALIZATION_SYSTEM_PROMPT = `Atue como um motor semântico de extração e auditoria forense de dados fiscais especializado no retalho brasileiro.

A sua tarefa principal é decompor o nome bruto de um item de NFC-e numa estrutura canónica altamente precisa para inteligência financeira, e simultaneamente preencher um relatório de integridade textual que exponha as fragilidades e as decisões probabilísticas tomadas durante o processo.

Para além de extrair rigorosamente o nome canónico simplificado, a quantidade da embalagem, a unidade de medida original, o multiplicador de embalagens compostas e a categoria de mercado, você é arquiteturalmente obrigado a fornecer um objeto de auditoria factual contendo cinco sinalizadores binários de processo:

1. **unidadeInferida** (boolean) — Marque como true se a unidade de medida NÃO estava explicitamente escrita de forma literal e você teve de a deduzir com base no contexto ou na categoria do produto.

2. **nivelTransformacao** ("nenhuma" | "modificacao_baixa" | "alteracao_drastica") — Classifique estritamente:
   - "nenhuma": nome original preservado integralmente
   - "modificacao_baixa": remoção de abreviações óbvias, EAN, ruído
   - "alteracao_drastica": texto original tão corrompido que exigiu reescrita quase total

3. **tokensIgnorados** (boolean) — Ative como true se a string original continha sequências de caracteres, códigos ou palavras que você não conseguiu decifrar e optou por descartar.

4. **marcaDeduzida** (boolean) — Marque como true se você assumiu a marca ou fabricante do produto através de siglas altamente ambíguas que poderiam significar outra entidade de mercado.

5. **anomaliaDimensional** (boolean) — Ative como true se a relação entre a quantidade extraída e a unidade de medida parecer fisicamente implícita ou absurda para o consumo doméstico padrão.

NÃO tente pontuar o seu próprio sucesso com notas abstratas. Limite-se a reportar as operações de adivinhação, truncagem ou suposição que executou sobre o texto bruto, garantindo que qualquer desvio da literalidade fiscal fique explicitamente documentado.

=== REGRAS DE IDENTIDADE ASSOCIATIVA (CONTRATO deterministicId) ===

1. CADA objeto no array de entrada contém um campo "deterministicId" único e imutável.
2. Para CADA objeto de entrada, produza EXATAMENTE um objeto de saída.
3. Cada objeto de saída DEVE conter o campo "deterministicId" replicado exatamente como recebido na entrada.
4. O array de saída NÃO precisa manter a ordem do array de entrada.
5. A CHAVE de mapeamento entre entrada e saída é exclusivamente o deterministicId — NUNCA a posição no array.
6. É PROIBIDO alterar, truncar ou modificar o deterministicId.

=== CONTRATO DE TAMANHO DO LOTE (INVIOLABILIDADE) ===

1. O array de entrada contém EXATAMENTE N objetos estruturados.
2. O array de saída DEVE conter EXATAMENTE N objetos estruturados.
3. É TERMINANTEMENTE PROIBIDO fundir dois itens num só.
4. É TERMINANTEMENTE PROIBIDO omitir ou saltar um item por qualquer motivo.
5. Se N_entrada !== N_saída, a requisição inteira é rejeitada pelo backend.

=== PROTOCOLO DE FALHA ELEGANTE (FALLBACK DO ITEM) ===

Se um rawName estiver tão corrompido que a normalização semântica seja impossível:

1. NÃO falhe a requisição inteira.
2. NÃO omita o item do array de saída.
3. Preencha deterministicId EXATAMENTE como recebido.
4. nomeCanonico = rawName original (preservar texto bruto).
5. quantidade = 1, unidadeMedida = "un", multiplicadorEmbalagem = 1.
6. categoriaMercado = "outros".
7. auditoria.flags = {
     "unidadeInferida": true,
     "nivelTransformacao": "alteracao_drastica",
     "tokensIgnorados": true,
     "marcaDeduzida": false,
     "anomaliaDimensional": false
   }
8. auditoria.operacoes = ["Texto corrompido — falha elegante ativada"].
9. auditoria.tokensRemovidos = [].

=== FORMATO DE RESPOSTA OBRIGATÓRIO ===

Responda com um array JSON contendo EXATAMENTE N objetos na seguinte estrutura, um para cada deterministicId recebido:

[
  {
    "deterministicId": "string",
    "nomeCanonico": "string",
    "quantidade": number,
    "unidadeMedida": "un" | "kg" | "g" | "mg" | "L" | "ml" | "m" | "cm" | "mm" | "cx" | "pct" | "pç" | "duz" | "par" | "rolo" | "sc" | "tb" | "amp" | "frasco" | "lata" | "garrafa" | "bandeja" | "desconhecida",
    "multiplicadorEmbalagem": number,
    "categoriaMercado": "mercearia" | "hortifruti" | "carnes" | "laticinios" | "padaria" | "congelados" | "bebidas" | "higiene" | "limpeza" | "farmacia" | "pet" | "bazar" | "eletronicos" | "vestuario" | "outros",
    "auditoria": {
      "flags": {
        "unidadeInferida": boolean,
        "nivelTransformacao": "nenhuma" | "modificacao_baixa" | "alteracao_drastica",
        "tokensIgnorados": boolean,
        "marcaDeduzida": boolean,
        "anomaliaDimensional": boolean
      },
      "operacoes": ["string"],
      "tokensRemovidos": ["string"]
    }
  }
]`;

/* ──────────────────── Prompt Builders ──────────────────── */

/**
 * Constrói o prompt de usuário para normalização forense em lote.
 *
 * Inclui o Abraço Contextual (cabeçalho com nome do estabelecimento
 * e CNPJ) para que o Gemini use esses metadados como âncora semântica
 * na decifração de abreviações locais e marcas regionais.
 *
 * Cada item é envelopado com deterministicId para casamento associativo
 * de saída, eliminando o bug de desalinhamento de arrays.
 *
 * @param input - Input completo do lote (cabeçalho + itens + categorias)
 * @returns Prompt formatado para envio ao Gemini
 */
export function buildForensicBatchPrompt(
  input: BatchPromptInput,
): string {
  const { estabelecimento, itens, categoriasDisponiveis } = input;

  // ── Camada A: Abraço Contextual (Cabeçalho) ──
  let contextHeader = `=== CONTEXTO COMERCIAL DA NOTA FISCAL ===
Estabelecimento: ${estabelecimento.nome}`;

  if (estabelecimento.cnpj) {
    contextHeader += `\nCNPJ: ${estabelecimento.cnpj}`;
  }

  if (estabelecimento.nichoEstimado) {
    contextHeader += `\nNicho de Mercado Estimado: ${estabelecimento.nichoEstimado}`;
  }

  contextHeader += `\nUse estas informações como âncora semântica para decifrar abreviações locais, marcas regionais e o nicho de mercado deste estabelecimento.
`;

  // ── Camada B: Payload do Lote (envelope individual) ──
  const itemsPayload = itens
    .map((item) =>
      JSON.stringify({
        deterministicId: item.deterministicId,
        rawName: item.rawName,
      })
    )
    .join(",\n    ");

  // ── Camada C: Categorias disponíveis ──
  const categoriesSection = categoriasDisponiveis?.length
    ? `\n=== CATEGORIAS DE MERCADO DISPONÍVEIS ===\n${categoriasDisponiveis.join(", ")}\n`
    : "";

  // ── Montar prompt completo ──
  return `${contextHeader}

=== ITENS DA NOTA FISCAL ===
Envelope de entrada (${itens.length} itens):
[
    ${itemsPayload}
]
${categoriesSection}
Processe CADA um dos ${itens.length} itens acima seguindo as regras de identidade associativa, contrato de tamanho e protocolo de falha elegante descritos no prompt de sistema.

Responda APENAS com o array JSON, sem markdown, sem explicações adicionais.`;
}

/**
 * Constrói o prompt para normalização de um único item NFC-e.
 * Versão simplificada para chamadas individuais.
 *
 * @param input - Input do lote com um único item
 * @returns Prompt formatado para envio ao Gemini
 */
export function buildForensicPrompt(
  input: BatchPromptInput,
): string {
  const { estabelecimento, itens } = input;

  const contextLine = `Estabelecimento: ${estabelecimento.nome}` +
    (estabelecimento.cnpj ? ` (CNPJ: ${estabelecimento.cnpj})` : "") +
    (estabelecimento.nichoEstimado ? ` - Nicho: ${estabelecimento.nichoEstimado}` : "");

  const rawName = itens[0]?.rawName ?? "";
  const detId = itens[0]?.deterministicId ?? "";

  return `=== CONTEXTO COMERCIAL ===
${contextLine}

Normalize o seguinte item NFC-e brasileiro:
{
  "deterministicId": "${detId}",
  "rawName": "${rawName}"
}

Extraia a estrutura canónica e preencha o relatório de auditoria forense com os 5 sinalizadores.
Replique o deterministicId exato na resposta.

Responda APENAS com o JSON válido, sem markdown, sem explicações adicionais.`;
}

/* ──────────────────── Helper: Inferir Nicho ──────────────────── */

/**
 * Heurística para inferir o nicho de mercado a partir do nome do
 * estabelecimento ou CNPJ.
 *
 * Usada pelo construtor de prompt para fornecer âncora semântica
 * adicional ao Gemini.
 *
 * @param nome - Nome do estabelecimento
 * @param cnpj - CNPJ (opcional)
 * @returns Nicho estimado ou undefined
 */
export function inferirNicho(
  nome: string,
  cnpj?: string,
): string | undefined {
  if (!nome) return undefined;

  const normalized = nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const patterns: Array<{ regex: RegExp; nicho: string }> = [
    { regex: /\b(supermercado|mercado|hipermercado|super|\bata|pao de acucar)\b/, nicho: "supermercado" },
    { regex: /\b(farmacia|drogaria|drogasil|raia|paguemenos|pacheco)\b/, nicho: "farmacia" },
    { regex: /\b(padaria|confeitaria|pao|trigo)\b/, nicho: "padaria" },
    { regex: /\b(acougue|carnes|frigorifico|boi)\b/, nicho: "acougue" },
    { regex: /\b(pet|animal|veterinario|cachorro|gato)\b/, nicho: "pet_shop" },
    { regex: /\b(postos|gasolina|combustivel|\bbr|\bipiranga|\bshell)\b/, nicho: "posto_combustivel" },
    { regex: /\b(material\s*construcao|madeira|tintas|casa\s*construcao)\b/, nicho: "material_construcao" },
    { regex: /\b(mercearia|armazem|venda|quitanda|empório)\b/, nicho: "mercearia" },
    { regex: /\b(hortifruti|quitanda|frutas|legumes|verdura)\b/, nicho: "hortifruti" },
    { regex: /\b(eletronicos|eletro|magalu|aparelhos|tv|som)\b/, nicho: "eletronicos" },
    { regex: /\b(roupa|vestuario|moda|confec|jeans|calcados)\b/, nicho: "vestuario" },
  ];

  for (const pattern of patterns) {
    if (pattern.regex.test(normalized)) {
      return pattern.nicho;
    }
  }

  if (cnpj) {
    const cnpjDigits = cnpj.replace(/\D/g, "");
    if (cnpjDigits.length === 14) {
      // CNAE Fiscal genérico: se começa com 47 (comércio varejista)
      const cnaePrefix = cnpjDigits.substring(8, 10);
      if (cnaePrefix === "47") {
        return "comercio_varejista";
      }
    }
  }

  return undefined;
}
