/**
 * Forensic Normalization Prompt — Gemini Integration
 *
 * Prompt mestre para o pipeline de normalização forense de dados fiscais.
 * Projetado para fornecer evidências factuais ao motor de confiança
 * determinística, eliminando autoavaliação subjetiva do modelo.
 *
 * Arquiteturalmente obrigatório: o modelo DEVE preencher o objeto
 * de auditoria com 5 sinalizadores binários de processo.
 */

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

Regras obrigatórias:
- Extraia SOMENTE dados presentes no nome bruto. Não invente informações.
- O nome canónico deve ser legível por humanos, sem siglas não explicadas.
- Preserve a marca quando estiver literalmente escrita. Só marque marcaDeduzida=true quando a marca foi inferida de siglas ambíguas.
- A quantidade deve ser numérica. Se não houver quantidade explícita, use 1.
- A unidade deve ser classificada nos tipos padrão: un, kg, g, L, ml, cx, pct, pç, etc.
- Se houver multiplicador composto (ex: "3x500ml"), extraia o multiplicador separadamente.
- Nunca ignore tokens que são claramente nomes de produtos.
- Reporte como tokensRemovidos apenas códigos EAN, numéricos puros ou caracteres ilegíveis.

Formato de resposta OBRIGATÓRIO (JSON válido, sem markdown):
{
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
}`;

/**
 * Gera o prompt de usuário para normalização forense de um item NFC-e.
 *
 * @param rawName - Nome bruto extraído da nota fiscal
 * @param existingCategories - Categorias de mercado disponíveis (opcional, para contexto)
 * @returns Prompt formatado para envio ao Gemini
 */
export function buildForensicPrompt(
  rawName: string,
  existingCategories?: string[],
): string {
  const categoryContext = existingCategories?.length
    ? `\nCategorias disponíveis no sistema: ${existingCategories.join(", ")}`
    : "";

  return `Normalize o seguinte nome bruto de item NFC-e brasileiro.
Extraia a estrutura canónica e preencha o relatório de auditoria forense com os 5 sinalizadores.

Nome bruto: "${rawName}"${categoryContext}

Responda APENAS com o JSON válido, sem markdown, sem explicações adicionais.`;
}

/**
 * Gera batch prompt para normalização de múltiplos itens.
 * Mais eficiente que chamadas individuais para lotes grandes.
 *
 * @param rawNames - Array de nomes brutos para normalizar
 * @returns Prompt formatado para processamento em lote
 */
export function buildForensicBatchPrompt(rawNames: string[]): string {
  const items = rawNames
    .map((name, i) => `${i + 1}. "${name}"`)
    .join("\n");

  return `Normalize os seguintes nomes brutos de itens NFC-e brasileiros.
Para CADA item, extraia a estrutura canónica e preencha o relatório de auditoria forense.

Itens:
${items}

Responda com um array JSON contendo exatamente ${rawNames.length} objetos, um para cada item na mesma ordem.
Cada objeto deve seguir o formato:
{
  "nomeCanonico": "string",
  "quantidade": number,
  "unidadeMedida": "un" | "kg" | "g" | "mg" | "L" | "ml" | "m" | "cm" | "mm" | "cx" | "pct" | "pç" | "duz" | "par" | "rolo" | "sc" | "tb" | "amp" | "frasco" | "lata" | "garrafa" | "bandeja" | "desconhecida",
  "multiplicadorEmbalagem": number,
  "categoriaMercado": "mercearia" | "hortifruti" | "carnes" | "laticinios" | "padaria" | "congelados" | "bebidas" | "higiene" | "limpeza" | "farmacia" | "pet" | "bazar" | "eletronicos" | "vestuario" | "outros",
  "auditoria": {
    "flags": { "unidadeInferida": boolean, "nivelTransformacao": "nenhuma" | "modificacao_baixa" | "alteracao_drastica", "tokensIgnorados": boolean, "marcaDeduzida": boolean, "anomaliaDimensional": boolean },
    "operacoes": ["string"],
    "tokensRemovidos": ["string"]
  }
}

Responda APENAS com o array JSON, sem markdown.`;
}
