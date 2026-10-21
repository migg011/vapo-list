# Parser de Listas de Compras: Arquitetura e Design

> **DOCUMENTO LEGADO — não confie no conteúdo.**
>
> Este documento descreve a arquitetura **antes** da reforma do código em
> português (fases 0 a 15 do `AGENTS.md`): os caminhos das pastas, os nomes
> dos módulos e o runtime do Gemini já não existem.
>
> A referência vigente é [`docs/architecture/OPERATIONAL_ARCHITECTURE.md`](../architecture/OPERATIONAL_ARCHITECTURE.md).
> O mapa de nomenclatura é [`docs/GLOSSARIO.md`](../GLOSSARIO.md).
>
> **Use este arquivo só como registro histórico.**

## Visão Geral

O `parseSimpleList.ts` é um módulo isolado responsável por transformar texto bruto (ex: lista copiada do WhatsApp) em dados estruturados compatíveis com o Firestore.

### Contrato Estável

```typescript
// Entrada
parseList(textoBruto: string): ParsedItem[]

// Saída
interface ParsedItem {
  name: string;        // Nome do item em lowercase
  qty: number;         // Quantidade (≥ 1)
  categoryId: string;  // ID da categoria
}
```

**Objetivo arquitetural:** Esta interface nunca muda. Permite trocar a implementação (dicionário → IA) sem afetar o resto da aplicação.

---

## Design Atual: Dicionário + Heurística

### Por que Dicionário?

| Critério | Avaliação |
|----------|-----------|
| **Velocidade** | ⭐⭐⭐⭐⭐ Instantâneo |
| **Confiabilidade** | ⭐⭐⭐⭐ Previsível, sem dependências externas |
| **Custo** | ⭐⭐⭐⭐⭐ Nenhum (sem API) |
| **Privacidade** | ⭐⭐⭐⭐⭐ Funciona offline |
| **Precisão** | ⭐⭐⭐ Limitado a keywords pré-definidas |
| **Manutenção** | ⭐⭐⭐⭐ Fácil expandir dicionário |

### Estrutura

```typescript
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  frutas: ["maçã", "banana", "laranja", ...],
  verduras: ["alface", "repolho", ...],
  // ... mais categorias
}
```

### Algoritmo

```
Para cada linha do texto:
  1. Normaliza (remove símbolos, espaços)
  2. Extrai quantidade (número no final)
  3. Procura no dicionário (primeira match ganha)
  4. Se não encontra → "mercearia" (fallback)
```

### Exemplos de Processamento

```
INPUT                    PROCESSAMENTO                  OUTPUT
────────────────────────────────────────────────────────────────────
"[x] Maçã 2"     →      Remove [x], extrai "2"      →  {name: "maçã", qty: 2, categoryId: "frutas"}
"🍊 Laranja"     →      Remove emoji, sem qty       →  {name: "laranja", qty: 1, categoryId: "frutas"}
"Quirera"        →      Não encontra no dict        →  {name: "quirera", qty: 1, categoryId: "mercearia"}
"[ ]"            →      Linha vazia após limpeza    →  (ignorada)
```

---

## Fluxo de Dados

```
┌─────────────────────────────────────┐
│  Texto Bruto (WhatsApp)             │
│  "[x] Maçã 2"                       │
│  "[ ] Leite"                        │
│  "🍊 Laranja 3"                     │
└──────────────┬──────────────────────┘
               │
               ▼
        ┌──────────────────────┐
        │ cleanVisualMarkers() │
        │ Remove: [ ], [x], 🍊 │
        └──────────┬───────────┘
                   │
                   ▼
        ┌──────────────────────┐
        │ extractQuantity()    │
        │ "Maçã 2" → qty: 2   │
        └──────────┬───────────┘
                   │
                   ▼
        ┌──────────────────────┐
        │ categorizeItem()     │
        │ Match: "frutas"      │
        └──────────┬───────────┘
                   │
                   ▼
  ┌────────────────────────────────┐
  │  ParsedItem[]                  │
  │  [{name: "maçã", qty: 2, ...}] │
  └────────────────────────────────┘
```

---

## Tolerância a Erros

### Entrada Robusta

O parser não lança exceções. Trata:

| Entrada | Comportamento |
|---------|---------------|
| `""` (string vazia) | Retorna `[]` |
| `null` / `undefined` | Retorna `[]` |
| Linhas vazias | Ignoradas |
| `"[ ][ ][ ]"` (apenas símbolos) | Ignoradas |
| Emojis demais | Removidos |
| Sem quantidade | `qty: 1` |
| Quantidade inválida | Processada como `parseInt()` retornar |
| Item desconhecido | Categoria: `"mercearia"` |

### Exemplo

```typescript
parseList("") → []
parseList(null) → []
parseList("   \n  \n   ") → []
parseList("☐☑☒") → []
```

---

## Extensibilidade do Dicionário

### Registrar Nova Categoria

```typescript
// Adiciona categoria dinamicamente
registerCategoryKeywords("congelados", ["gelo", "picolé", "frozen"]);

// Agora funciona:
parseList("picolé 3")
// → {name: "picolé", qty: 3, categoryId: "congelados"}
```

### Remover Categoria

```typescript
unregisterCategory("congelados");
```

### Acessar Keywords

```typescript
const keywords = getCategoryKeywords();
// keywords.frutas → ["maçã", "banana", ...]
```

---

## Limitações Conhecidas

| Limitação | Exemplos | Workaround |
|-----------|----------|-----------|
| Sem contexto | "fruta" ≠ "maçã" | Expandir dicionário |
| Ambiguidade | "leite" poderia ser laticínio ou bebida | Primeira match ganha |
| Typos | "tomte" em vez de "tomate" | IA futuro |
| Quantidade implícita | "dúzia de ovos" | Dicionário + regex avançado |
| Compostas | "suco de laranja" pode categorizar errado | IA futuro |

---

## Roadmap: Integração com IA

### Fase 1 (ATUAL)

- ✅ Dicionário + Heurística
- ✅ Sem API, offline-first
- ✅ Rápido e previsível
- ⚠️ Precisão limitada

### Fase 2 (PRÓXIMO)

- Hybrid: Dicionário + Cache de IA
- Se encontrou no dicionário → retorna imediatamente
- Se não encontrou → chama IA com cache em localStorage
- Melhora progressiva sem latência

### Fase 3 (FUTURO)

- Full AI: Substitui `parseList` por `parseListAI`
- Usa Gemini/OpenAI com prompt estruturado
- Mais preciso, menos performance
- Requer internet + API key

---

## Padrão de Substituição (Adapter)

### Hoje (Dicionário)

```typescript
// src/lib/parseSimpleList.ts
export function parseList(text: string): ParsedItem[] {
  // Implementação com dicionário
}
```

### Amanhã (IA)

```typescript
// src/lib/parseAIList.ts
export function parseList(text: string, options?: ParseOptions): ParsedItem[] {
  // Implementação com Gemini/OpenAI
}
```

### Call Site (SEM MUDANÇA)

```typescript
// Componente React - não precisa mudar!
import { parseList } from "@/lib/parseSimpleList";

const items = parseList(userText);
addItemsToList(items);
```

### Migração Gradual

```typescript
// Opção 1: Feature flag
const items = useAI 
  ? parseListAI(text) 
  : parseList(text);

// Opção 2: Substituição simples
// import { parseList } from "@/lib/parseAIList"; // troca arquivo
// resto do código continua idêntico
```

---

## Guia de Implementação: Versão com IA

### Assinatura (Mantém Compatibilidade)

```typescript
export function parseList(
  text: string, 
  options?: AIParseOptions
): ParsedItem[] {
  // Sempre retorna ParsedItem[]
  // Nunca lança exceção
  // Fallback para dicionário em caso de erro
}
```

### Fluxo com IA

```
┌─────────────────────────────┐
│  Texto Bruto                │
└────────────┬────────────────┘
             │
             ▼
    ┌───────────────────┐
    │ AI API Call       │
    │ (com prompt)      │
    └────────┬──────────┘
             │
             ▼
    ┌──────────────────────┐
    │ Valida JSON Retorno  │
    └────────┬─────────────┘
             │
        ┌────┴────┐
        │          │
    ✅ JSON      ❌ Error
    válido        Timeout
        │          API Fail
        │          │
        ▼          ▼
   Return     Fallback
   ParsedItem[]  parseList()
   (IA)      (Dicionário)
```

### Validação Obrigatória

```typescript
function validateAIResponse(response: unknown): ParsedItem[] | null {
  // 1. Verifica se é array
  if (!Array.isArray(response)) return null;
  
  // 2. Valida cada item
  for (const item of response) {
    if (
      !item.name ||
      !Number.isInteger(item.qty) ||
      item.qty < 1 ||
      !item.categoryId
    ) {
      return null;
    }
  }
  
  // 3. Tudo válido
  return response;
}
```

### Fallback Crítico

```typescript
export async function parseListAI(text: string): Promise<ParsedItem[]> {
  try {
    const response = await callGeminiAPI(text);
    const validated = validateAIResponse(response);
    
    if (validated) {
      return validated;
    }
  } catch (err) {
    console.error("AI parse failed:", err);
    // Log para monitoramento
  }
  
  // FALLBACK: volta ao dicionário
  return parseListDictionary(text);
}
```

### Prompt para IA (Exemplo)

```
Analise a lista de compras e retorne JSON com estrutura:
{
  items: [
    {name: string, qty: number, categoryId: string},
    ...
  ]
}

Categorias disponíveis: frutas, verduras, raizes, proteinas, laticinio, pao, cereais, temperos, bebidas, doces, limpeza, higiene, mercearia

Lista:
${text}

Retorne APENAS JSON válido, sem explicações.
```

---

## Integração com UI/Hooks

### Padrão de Uso em Componente

```typescript
import { useState } from "react";
import { parseList } from "@/lib/parseSimpleList";

export function ImportListView() {
  const [items, setItems] = useState<ParsedItem[]>([]);
  const [loading, setLoading] = useState(false);

  const handleImport = async (text: string) => {
    setLoading(true);
    try {
      // Função estável: funciona com dicionário ou IA
      const parsed = parseList(text);
      
      // Adiciona ao estado
      for (const item of parsed) {
        await addItemToList(item);
      }
      
      showToast(`Importados ${parsed.length} items`);
    } catch (err) {
      showToast("Erro ao importar", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <textarea 
        onPaste={(e) => handleImport(e.clipboardData.getData("text"))}
        placeholder="Cole sua lista aqui..."
      />
      {loading && <Spinner />}
      <p>{items.length} items detectados</p>
    </div>
  );
}
```

### Integração com Hook

```typescript
import { useCallback } from "react";
import { parseList } from "@/lib/parseSimpleList";

export function useListImport() {
  const parseAndAdd = useCallback(async (rawText: string) => {
    const items = parseList(rawText); // Síncrono!
    
    for (const item of items) {
      await addItemToList(item);
    }
    
    return items.length;
  }, []);

  return { parseAndAdd };
}
```

---

## Testes

### Executar Testes

```bash
npm run test -- parseSimpleList.test.ts
```

### Cobertura

- ✅ Entrada vazia/inválida
- ✅ Limpeza de símbolos
- ✅ Extração de quantidade
- ✅ Categorização
- ✅ Casos complexos
- ✅ Performance

---

## Performance

| Métrica | Valor |
|---------|-------|
| Items/segundo | ~100.000 |
| Tempo para 1.000 items | <10ms |
| Overhead de memória | Negligenciável |
| Suporta offline | ✅ Sim |

---

## Segurança

### Sem Vulnerabilidades Conhecidas

- ❌ Sem eval/execução de código
- ❌ Sem XSS (apenas string matching)
- ❌ Sem SQL injection (sem BD)
- ✅ Sem dependências vulneráveis
- ✅ Sem acesso a APIs externas

---

## Checklist para Produção

- ✅ Testes abrangentes (25+ casos)
- ✅ Sem dependências externas
- ✅ Sem acoplamento com React/Firebase
- ✅ Assinatura estável para futura IA
- ✅ Documentação completa
- ✅ Exemplos realistas
- ✅ Performance validada
- ✅ Fallbacks para erros

---

## Próximos Passos

1. **Hoje**: Usar `parseList` com dicionário
2. **Semana que vem**: Integrar UI de importação
3. **Mês que vem**: Considerar Hybrid (Dict + IA cache)
4. **Q4**: Avaliar Full AI se houver demanda

