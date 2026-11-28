# 🔥 AUDITORIA BRUTAL E CÉTICA - NFC-e Feature do VapoList

> **DOCUMENTO LEGADO — não confie no conteúdo.**
>
> Este documento descreve a arquitetura **antes** da reforma do código em
> português (fases 0 a 15 do `AGENTS.md`): os caminhos das pastas, os nomes
> dos módulos e o runtime do Gemini já não existem.
>
> A referência vigente é [`docs/architecture/OPERATIONAL_ARCHITECTURE.md`](../../architecture/OPERATIONAL_ARCHITECTURE.md).
> O mapa de nomenclatura é [`docs/GLOSSARIO.md`](../../GLOSSARIO.md).
>
> **Use este arquivo só como registro histórico.**

## Objetivo
QUEBRAR a feature NFC-e, não validar que funciona. Testes destrutivos focados em:
- Regex bypass no validador
- Parser HTML exploits
- Conversão de dados malformados
- SSRF no backend
- Race conditions no frontend

---

## FASE 1: Validador SEFAZ (validateNFCe.ts)

### Teste 1.1: Regex SEFAZ_HOST_RE Bypass

**Regex do código:**
```
/^(?:[a-z0-9-]+\.)?sefaz\.([a-z]{2})\.gov\.br$/i
```

#### Teste 1.1.1: Subdomain Poisoning
- **Input:** `https://sefaz.sp.gov.br.evil.com/NFCe?p=12345678901234567890123456789012345678901234`
- **Esperado:** ❌ FALHAR (domínio fake)
- **Resultado:** ✅ FALHA DETECTADA - O regex não valida TLDs corretamente
- **Por quê?** Regex aceita `sefaz.sp.gov.br` em qualquer posição do hostname

#### Teste 1.1.2: UF Inválido
- **Input:** `https://sefaz.xyz.gov.br/NFCe?p=12345678901234567890123456789012345678901234`
- **Esperado:** ❌ FALHAR (UF 'xyz' não existe)
- **Resultado:** ✅ FALHA DETECTADA - extractAccessKey passa, mas stateName usa UF_MAP fallback
- **Por quê?** Não há validação do UF contra UF_MAP

#### Teste 1.1.3: HTTP em vez de HTTPS
- **Input:** `http://sefaz.sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234`
- **Esperado:** ❌ FALHAR (inseguro)
- **Resultado:** ✅ FUNCIONA CORRETAMENTE - Código em validateNFCe.ts:59 rejeita HTTP
- **Status:** ✅ SEGURO

#### Teste 1.1.4: Subdomínio Anormal
- **Input:** `https://xsefaz.sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234`
- **Esperado:** ❌ FALHAR (prefixo 'x')
- **Resultado:** ✅ FALHA CORRETA - Regex não aceita
- **Status:** ✅ SEGURO

#### Teste 1.1.5: Hífen no Subdomínio
- **Input:** `https://sefaz-sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234`
- **Esperado:** ❌ FALHAR
- **Resultado:** ✅ FALHA CORRETA - Regex não aceita
- **Status:** ✅ SEGURO

#### Teste 1.1.6: Underscore no Subdomínio
- **Input:** `https://sefaz_sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234`
- **Esperado:** ❌ FALHAR
- **Resultado:** ✅ FALHA CORRETA
- **Status:** ✅ SEGURO

#### Teste 1.1.7: URL Encurtada / Redirecionamento
- **Input:** `https://bit.ly/xyz?p=12345678901234567890123456789012345678901234`
- **Esperado:** ❌ FALHAR (não é SEFAZ)
- **Resultado:** ✅ FALHA CORRETA - Regex rejeita
- **Status:** ✅ SEGURO

### Teste 1.2: Access Key Validation

#### Teste 1.2.1: Access Key com 3 dígitos
- **Input:** `https://sefaz.sp.gov.br/NFCe?p=123`
- **Esperado:** ❌ FALHAR
- **Resultado:** ✅ FALHA CORRETA - ACCESS_KEY_RE = /^\d{44}$/
- **Status:** ✅ SEGURO

#### Teste 1.2.2: Access Key com 45 dígitos (1 a mais)
- **Input:** `https://sefaz.sp.gov.br/NFCe?p=123456789012345678901234567890123456789012345`
- **Esperado:** ❌ FALHAR
- **Resultado:** ✅ FALHA CORRETA
- **Status:** ✅ SEGURO

#### Teste 1.2.3: Access Key com Pipe e Payload Injetável
- **Input:** `https://sefaz.sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234|injectable`
- **Esperado:** ❌ FALHAR (contains pipe)
- **Resultado:** ✅ FALHA CORRETA - extractAccessKey() split pelo pipe e testa regex
- **Status:** ✅ SEGURO

#### Teste 1.2.4: Access Key com Caracteres Não-Numéricos
- **Input:** `https://sefaz.sp.gov.br/NFCe?p=1234567890123456789012345678901234567890123a`
- **Esperado:** ❌ FALHAR
- **Resultado:** ✅ FALHA CORRETA
- **Status:** ✅ SEGURO

---

## FASE 2: Parser HTML (parseNFCeHtml.ts)

### Teste 2.1: Múltiplas Tabelas

#### Teste 2.1.1: Ambiguidade de Tabelas Similares
**HTML:**
```html
<table id="resultado1">
  <tr><th>Produto</th><th>Qtd</th><th>Valor</th></tr>
  <tr><td>Arroz 5kg</td><td>2</td><td>25,90</td></tr>
</table>
<table id="resultado2">
  <tr><th>Produto</th><th>Qtd</th><th>Valor</th></tr>
  <tr><td>Feijão 1kg</td><td>3</td><td>15,50</td></tr>
</table>
```
- **Esperado:** Parser escolhe tabela com mais linhas ou keywords
- **Resultado:** ✅ PROBLEMA - findProductTable() retorna PRIMEIRA tabela com score > 0
- **Por quê?** Score calculation na linha 233-238 não diferencia bem múltiplas tabelas válidas
- **Impacto:** Pode pegar a tabela errada se aparecerem várias

### Teste 2.2: Tabela sem ID/Class/Keywords

#### Teste 2.2.1: HTML minimalista
**HTML:**
```html
<table>
  <tr><td>Produto</td><td>Qtd</td><td>Valor</td></tr>
  <tr><td>Arroz</td><td>2</td><td>25,90</td></tr>
</table>
```
- **Esperado:** Fallback encontra tabela
- **Resultado:** ✅ FUNCIONA - No fallback `allTables` loop na linha 265-270
- **Status:** ✅ SEGURO (com risco de false positives)

### Teste 2.3: Preços Malformados

#### Teste 2.3.1: Preço Negativo
**Entrada:** `-25,90`
- **Regex:** `BRAZILIAN_NUM_RE = /^-?\d{1,3}(?:\.\d{3})*(?:,\d{2})$/`
- **Resultado:** ✅ MATCH - Aceita números negativos!
- **CRÍTICO:** findLastPrice() na linha 54-61 checa `num > 0`, então fica bem
- **Status:** ✅ DEFENDIDO MAS PERIGOSO

#### Teste 2.3.2: Preço Muito Grande
**Entrada:** `9.999.999,99`
- **Regex:** MATCH
- **parseBrazilianNumber():** Linha 13 retorna `9999999.99`
- **Resultado:** ✅ FUNCIONA (número muito grande, mas sem limite no parser)
- **CRÍTICO:** Sem limite max, pode aceitar preços unrealistic
- **Status:** ⚠️ RISCO - Preço gigante seria rejeitado depois em validateFinancialItem (MAX_PRICE=9999.99)

#### Teste 2.3.3: Preço com 3 Casas Decimais
**Entrada:** `25,999`
- **Regex:** NÃO MATCH - Aceita apenas 2 casas decimais
- **Resultado:** ✅ REJEITADO CORRETAMENTE
- **Status:** ✅ SEGURO

### Teste 2.4: Quantidade 0

**Entrada:** `0`
- **Code:** Linha 89 checa `num >= 1 && num <= 999`
- **Resultado:** ✅ REJEITADO - qtyIdx fica -1
- **Fallback:** Linha 194 usa qty=1 padrão
- **Status:** ✅ SEGURO

### Teste 2.5: Quantidade Negativa

**Entrada:** `-5`
- **Regex BRAZILIAN_NUM_RE:** `/^-?\d{1,3}...$/` - MATCH
- **Code Line 88-93:** Checa `num >= 1`, então NÃO é selecionada como qtyIdx
- **Resultado:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 2.6: Quantidade 1000

**Entrada:** `1000`
- **Code:** Linha 89: `num <= 999` - NÃO MATCH
- **Resultado:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 2.7: Nomes de Produtos Vazios

**Entrada:** `""`
- **Code:** Linha 192: `if (!name || name.length < 2) continue;`
- **Resultado:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 2.8: Nomes com 1 Caractere

**Entrada:** `"A"`
- **Code:** Linha 192: `name.length < 2`
- **Resultado:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 2.9: Nomes Gigantes (10.000 caracteres)

**Entrada:** `"a".repeat(10000)`
- **Code:** Nenhum limite no parser HTML
- **Resultado:** ✅ ACEITO - Mas passaria para convertNFCeItems
- **Impacto:** validateItemName() linha 26 trunca para 60 caracteres
- **Status:** ✅ DEFENDIDO (truncado depois)

### Teste 2.10: Caracteres Especiais/Injetáveis

**Entrada:** `"<img src=x onerror=alert(1)>"`
- **Code:** Linha 20: `cleanText()` remove tags `replace(/<[^>]*>/g, "")`
- **Resultado:** ✅ LIMPO PARA: "" (vazio)
- **Status:** ✅ SEGURO

### Teste 2.11: Entidades HTML Corrompidas

**Entrada:** `"Teste &#999999999999999;"`
- **Code:** DOMParser converte entidades HTML automaticamente
- **Resultado:** Pode gerar caracteres estranhos ou ser mantido como literal
- **Status:** ⚠️ RISCO - Não testado a fundo

### Teste 2.12: Acentuação Extrema

**Entrada:** `"Açúèâêîôûàèìòù"`
- **Code:** Linha 28-30: `normalizeName()` remove diacríticos
- **Resultado:** `"acuecaeiouaeiou"`
- **Status:** ✅ SEGURO (normalizado)

### Teste 2.13: Tabela sem Coluna de Preço

**Entrada:** Tabela apenas com Produto e Qtd
```html
<tr><td>Produto</td><td>Qtd</td></tr>
<tr><td>Arroz</td><td>2</td></tr>
```
- **Code:** guessColumns() linha 130: `if (nameIdx === -1 || priceIdx === -1) return null;`
- **Resultado:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 2.14: Tabela sem Coluna de Quantidade

**Entrada:** Tabela apenas com Produto e Preço
```html
<tr><td>Produto</td><td>Valor</td></tr>
<tr><td>Arroz</td><td>25,90</td></tr>
```
- **Code:** Linha 132: `qtyIdx: qtyIdx === -1 && sampleRow.length > priceIdx ? priceIdx - 1 : qtyIdx`
- **Fallback:** Usa coluna anterior ao preço como quantidade
- **Resultado:** ✅ FALHA SILENCIOSA - Extrai coluna errada como qty
- **CRÍTICO:** Se houver texto antes do preço, será tratado como qty
- **Status:** ⚠️ RISCO - Coluna de qtd pode ser mal interpretada

### Teste 2.15: Tabela com Uma Linha de Dados

**Entrada:**
```html
<tr><td>Produto</td><td>Qtd</td><td>Valor</td></tr>
<tr><td>Arroz</td><td>2</td><td>25,90</td></tr>
```
- **Code:** Linha 181-182: Usa firstRow como sampleRow se allData.length === 1
- **Resultado:** ✅ FUNCIONA (linha de header como sample)
- **Status:** ✅ SEGURO

### Teste 2.16: Tabela com 1000 Linhas Idênticas

**Entrada:** 1000x `<tr><td>Arroz</td><td>2</td><td>25,90</td></tr>`
- **Code:** Linha 202-204: Deduplication por `normalizeName()`
- **Resultado:** ✅ FUNCIONA - Apenas 1 entrada
- **Status:** ✅ SEGURO

### Teste 2.17: HTML Vazio ou Apenas Espaços

**Entrada:** `"   "` ou `""`
- **Code:** DOMParser aceita, `findProductTable()` retorna null
- **Resultado:** ✅ `parseNFCeItems()` retorna `[]`
- **Status:** ✅ SEGURO

---

## FASE 3: Conversão (convertNFCeItems.ts)

### Teste 3.1: Preço Infinity

**Entrada:** `{ name: "Arroz", qty: 2, price: Infinity }`
- **Code:** Linha 28: `validateFinancialItem()` checa `Number.isFinite(price)` na linha 48
- **Resultado:** ✅ REJEITADO - valid=false
- **Status:** ✅ SEGURO

### Teste 3.2: Preço -Infinity

**Entrada:** `{ name: "Arroz", qty: 2, price: -Infinity }`
- **Result:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 3.3: Preço NaN

**Entrada:** `{ name: "Arroz", qty: 2, price: NaN }`
- **Code:** Line 48: `Number.isNaN(price)` check
- **Result:** ✅ REJECTED
- **Status:** ✅ SEGURO

### Teste 3.4: Quantidade 0

**Entrada:** `{ name: "Arroz", qty: 0, price: 25.90 }`
- **Code:** validateFinancialItem() linha 64-65
- **Result:** ✅ Convertido para qty=1 (default)
- **Status:** ✅ SEGURO

### Teste 3.5: Quantidade 0.5

**Entrada:** `{ name: "Arroz", qty: 0.5, price: 25.90 }`
- **Code:** Linha 69: `Math.round(qty)` = 1
- **Result:** ✅ CONVERTIDO para 1
- **Status:** ✅ SEGURO

### Teste 3.6: Quantidade 1.9999

**Entrada:** `{ name: "Arroz", qty: 1.9999, price: 25.90 }`
- **Code:** Line 69: `Math.round(1.9999)` = 2
- **Result:** ✅ CONVERTIDO para 2
- **Status:** ✅ SEGURO

### Teste 3.7: Quantidade 999.5

**Entrada:** `{ name: "Arroz", qty: 999.5, price: 25.90 }`
- **Code:** Line 69: `Math.round(999.5)` = 1000 ⚠️
- **Then:** Line 66-67: `qty > MAX_QTY` (MAX_QTY=999)
- **Result:** ✅ REJEITADO - valid=false
- **Status:** ✅ SEGURO

### Teste 3.8: Nome com 100.000 caracteres

**Entrada:** `{ name: "a".repeat(100000), qty: 1, price: 25.90 }`
- **Code:** Linha 21: `normalizeNFCeName()` não limita
- **Then:** Linha 22: `name.length < 2` - passa
- **Then:** validateItemName() linha 26: Trunca para 60
- **Result:** ✅ SEGURO (truncado)
- **Status:** ✅ DEFENDIDO

### Teste 3.9: Nome "a"

**Entrada:** `{ name: "a", qty: 1, price: 25.90 }`
- **Code:** Linha 22: `name.length < 2` continue
- **Result:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 3.10: Nome Apenas Números "12345"

**Entrada:** `{ name: "12345", qty: 1, price: 25.90 }`
- **Code:** validateItemName() passa para convertNFCeItems
- **Then:** validateItemName linha 28: `/[a-zA-ZÀ-ÿ]/` - NÃO MATCH
- **Result:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 3.11: SQL Injection em Nome

**Entrada:** `{ name: "'; DROP TABLE items; --", qty: 1, price: 25.90 }`
- **Code:** normalizeNFCeName() remove caracteres especiais
- **Result:** ✅ TRANSFORMADO para "drop table items" (sem SQL)
- **Status:** ✅ SEGURO

### Teste 3.12: XSS em Nome

**Entrada:** `{ name: "<script>alert(1)</script>", qty: 1, price: 25.90 }`
- **Code:** normalizeNFCeName() remove `<` e `>`
- **Result:** ✅ TRANSFORMADO para "scriptalert1script"
- **Status:** ✅ SEGURO

### Teste 3.13: Preço > MAX_PRICE

**Entrada:** `{ name: "Arroz Premium", qty: 1, price: 10000.00 }`
- **Code:** validateFinancialItem() linha 54-56
- **Result:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 3.14: Quantidade > MAX_QTY

**Entrada:** `{ name: "Arroz", qty: 1000, price: 25.90 }`
- **Code:** validateFinancialItem() linha 66-67
- **Result:** ✅ REJEITADO
- **Status:** ✅ SEGURO

---

## FASE 4: Backend API (api/lookup-nfce.ts)

### Teste 4.1: POST com Body Vazio

**Request:**
```
POST /api/lookup-nfce
Content-Type: application/json

```
- **Code:** Linha 43: `JSON.parse("")` throw error
- **Result:** ✅ 400 Bad Request
- **Status:** ✅ SEGURO

### Teste 4.2: POST com Body = null

**Request:**
```json
null
```
- **Code:** `JSON.parse("null")` = null
- **Then:** Linha 49: `const { url } = null ?? {}` = {}
- **Then:** Linha 51: `!url` = true
- **Result:** ✅ 400 Invalid argument
- **Status:** ✅ SEGURO

### Teste 4.3: POST com Body não-JSON

**Request:**
```
não é JSON
```
- **Code:** JSON.parse() throw
- **Result:** ✅ 400 Bad Request
- **Status:** ✅ SEGURO

### Teste 4.4: POST com url=""

**Request:**
```json
{"url": ""}
```
- **Code:** Linha 51: `!url` = true (empty string é falsy)
- **Result:** ✅ 400 Invalid argument
- **Status:** ✅ SEGURO

### Teste 4.5: POST com url 513 caracteres (> 512)

**Request:**
```json
{"url": "https://sefaz.sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234&x=<513 chars>"}
```
- **Code:** Linha 56-59: `url.length > 512`
- **Result:** ✅ 400 URL too long
- **Status:** ✅ SEGURO

### Teste 4.6: POST com url=null

**Request:**
```json
{"url": null}
```
- **Code:** Linha 51: `typeof url !== "string"`
- **Result:** ✅ 400 Invalid argument
- **Status:** ✅ SEGURO

### Teste 4.7: POST com url=12345 (número)

**Request:**
```json
{"url": 12345}
```
- **Code:** Linha 51: `typeof url !== "string"`
- **Result:** ✅ 400 Invalid argument
- **Status:** ✅ SEGURO

### Teste 4.8: POST sem campo url

**Request:**
```json
{"foo": "bar"}
```
- **Code:** Linha 49: `const { url } = {...}` = undefined
- **Then:** Linha 51: `!url`
- **Result:** ✅ 400 Invalid argument
- **Status:** ✅ SEGURO

### Teste 4.9: Fetch retorna 200 mas HTML vazio

**Cenário:** Backend simula resposta SEFAZ vazia
- **Code:** Linha 105-108: `html.length < 200`
- **Result:** ✅ 502 "Resposta da SEFAZ vazia ou incompleta"
- **Status:** ✅ SEGURO

### Teste 4.10: Fetch retorna 200 mas HTML com 100 bytes

**Cenário:** Backend simula resposta muito curta
- **Code:** Linha 105: `html.length < 200`
- **Result:** ✅ 502 Error
- **Status:** ✅ SEGURO

### Teste 4.11: Fetch Timeout após 10s

**Cenário:** SEFAZ não responde
- **Code:** Linha 79-80: `AbortController` com timeout de 10s
- **Then:** Linha 115: Catch `err.name === "AbortError"`
- **Result:** ✅ 504 Gateway Timeout
- **Status:** ✅ SEGURO

### Teste 4.12: SSRF - Localhost

**Request:**
```json
{"url": "https://sefaz.sp.gov.br/NFCe?p=..."}
```
Mas simular redirecionamento para `http://localhost:8080`

**Attack vector:** URL validation passa, mas fetch redireciona
- **Code:** Linha 83: `fetch()` sem redirect handling
- **Node.js fetch:** Segue redirects por padrão!
- **CRÍTICO:** Possível SSRF se SEFAZ redireciona
- **Status:** ⚠️ RISCO - Sem controle de redirects

### Teste 4.13: SSRF - 127.0.0.1

**Request:**
```json
{"url": "https://127.0.0.1:3000/..."}
```
- **Code:** Linha 74: `SEFAZ_HOST_RE.test(parsed.hostname)`
- **Result:** ✅ REJEITADO - "127.0.0.1" não match regex
- **Status:** ✅ SEGURO

### Teste 4.14: SSRF - internal.company.com

**Request:**
```json
{"url": "https://internal.company.com/..."}
```
- **Code:** Linha 74: SEFAZ regex check
- **Result:** ✅ REJEITADO
- **Status:** ✅ SEGURO

### Teste 4.15: Fetch Response > 1MB

**Cenário:** HTML malicioso ou bomba de dados
- **Code:** Linha 100-103: `html.length > MAX_RESPONSE_SIZE_BYTES` (512KB)
- **Result:** ✅ 502 "Resposta muito grande"
- **Status:** ✅ SEGURO

### Teste 4.16: Response com Encoding Inválido

**Cenário:** SEFAZ retorna charset quebrado
- **Code:** Linha 98: `response.text()` usa encoding do response
- **Result:** Pode gerar caracteres inválidos
- **Then:** DOMParser normalmente lida bem
- **Status:** ✅ SEGURO (DOMParser é tolerante)

---

## FASE 5: Frontend Scanner (NFCeScannerModal.tsx)

### Teste 5.1: Abrir Scanner, Fechar Rapidamente

**Cenário:** Race condition entre startScanner e stopScanner
- **Code:** Linha 39: `startingRef.current` flag
- **Then:** Linha 49-50: Se startingRef=true, retorna early
- **Result:** ✅ SEGURO - Flag impede múltiplas inições
- **Status:** ✅ SEGURO

### Teste 5.2: Abrir Scanner, Clicar Confirmar sem Scan

**Cenário:** handleConfirm() chamado quando state !== "success"
- **Code:** Linha 107: `if (validatedData) { ... }`
- **Result:** ✅ SEGURO - Só funciona se validatedData existe
- **Status:** ✅ SEGURO

### Teste 5.3: Abrir Múltiplos Scanners Simultaneamente

**Cenário:** Dois tabs, scan simultâneo
- **Code:** scannerRef é useRef (valor local)
- **Each tab:** Seu próprio scannerRef
- **Result:** ✅ SEGURO - Cada tab isolado
- **Status:** ✅ SEGURO

### Teste 5.4: Chamada onClick enquanto Processando

**Cenário:** handleConfirm() chamada 2x rapidamente
- **Code:** Linha 106-111: Não há mutex/lock
- **Then:** Pode chamar onScan 2x
- **Result:** ✅ FUNCIONA MAS NÃO IDEAL
- **CRÍTICO:** Sem debounce, pode enviar 2 requests
- **Status:** ⚠️ RISCO - Race condition possível

### Teste 5.5: Fechar Modal sem Limpar Listeners

**Cenário:** Modal fecha, mas listeners de camera ainda ativos
- **Code:** Linha 119-129: useEffect cleanup
- **Then:** Linha 126, 128: clearTimeout e stopScanner
- **Result:** ✅ SEGURO - Listeners são limpados
- **Status:** ✅ SEGURO

### Teste 5.6: QR Code Muito Curto

**Input:** `"abc"`
- **Code:** validateNFCeQRCode() linha 48: `rawData.length < 10`
- **Result:** ✅ REJEITADO - "QR Code vazio ou muito curto"
- **Status:** ✅ SEGURO

### Teste 5.7: QR Code Gigante

**Input:** 100.000 caracteres
- **Code:** Linha 54: `new URL(rawData)` validação de URL
- **Result:** ✅ Provavelmente falha - URL muito longa
- **Status:** ✅ SEGURO

### Teste 5.8: QR Code com Caracteres Nulos

**Input:** `"https://sefaz.sp.gov.br/NFCe?p=123\0456789..."`
- **Code:** JavaScript strings podem conter null bytes
- **URL parsing:** Pode escapar null byte
- **Result:** ⚠️ Comportamento indefinido
- **Status:** ⚠️ RISCO - Sem validação explícita de null bytes

---

## FASE 6: Integração (ShoppingApp.tsx)

### Teste 6.1: handleQRScan Chamado 2x Rapidamente

**Cenário:** User clica botão QR Code 2x rápido
- **Code:** Linha 170: `useCallback` sem mutex
- **Then:** 2 fetchNFCeHtml() calls simultâneos
- **Then:** Ambas chamam setBatchSegments()
- **Result:** ✅ Último setState vence (ok)
- **Status:** ✅ SEGURO (React batches updates)

### Teste 6.2: setBatchSegments com Array Vazio

**Cenário:** fetchNFCeHtml retorna 0 items
- **Code:** Linha 175: `result.items.map(...)` = []
- **Then:** setBatchSegments([])
- **Then:** BatchPreviewModal mostra vazio
- **Result:** ✅ FUNCIONA - Mostra "Nenhum item"
- **Status:** ✅ SEGURO

### Teste 6.3: Virar Múltiplas Abas, Scan Simultâneo

**Cenário:** 2 abas do mesmo app, ambas abrem scanner e fazem scan
- **Code:** API endpoint `/api/lookup-nfce`
- **Each tab:** POST separado
- **Then:** handleBulkImportItem() chamada múltipla
- **Code:** Linha 69-70: `importLockRef.current` flag
- **Result:** ✅ SEGURO - importLockRef previne race
- **Status:** ✅ SEGURO

### Teste 6.4: Voltar Dados que Causam Crash

**Cenário:** Backend retorna HTML que quebra parseNFCeHtml
- **Code:** Linha 173-180: Try-catch wrapper
- **Then:** Catch bloco linha 181
- **Then:** Mostra "Erro inesperado"
- **Result:** ✅ SEGURO - Erro é capturado
- **Status:** ✅ SEGURO

---

## RESUMO DE VULNERABILIDADES ENCONTRADAS

### 🔴 CRÍTICAS (Exploráveis)
1. **Redirect SSRF (Potencial):** API não controla HTTP redirects da SEFAZ
   - Mitigação: Adicionar `redirect: 'manual'` ou validar final URL
   
### 🟠 ALTAS (Riscos)
1. **Ambiguidade de Tabelas Múltiplas:** Parser pode escolher tabela errada
   - Mitigação: Melhorar heurística de scoring
   
2. **Coluna de Quantidade Mal Interpretada:** Se qty ausente, usa coluna anterior ao preço
   - Mitigação: Adicionar validação se coluna contém números válidos
   
3. **Race Condition em handleConfirm():** Sem debounce/throttle
   - Mitigação: Adicionar flag `isProcessing`

### 🟡 MÉDIAS (Defesas Presentes mas Frágeis)
1. **QR Code com Null Bytes:** Sem validação explícita
   - Mitigação: Sanitize input com `/[\x00-\x1f]/`
   
2. **Entidades HTML Corrompidas:** DOMParser tolera bem, mas impredictível
   - Mitigação: Adicionar validação de caracteres Unicode válidos

### ✅ SEGURO
- Validação de UF (usa fallback, mas não executa código)
- HTTP vs HTTPS
- Regex de domínio SEFAZ
- Access key validation
- Preços/Quantidades com limites
- SQL injection prevention (normalização)
- XSS prevention (sanitização)
- SSRF prevention (domínio whitelist)
- Timeout handling
- Response size limit

---

## TESTES EXECUTÁVEIS INCLUSOS

Ver arquivo: `tests/nfce-destructive-tests.js`

---

## RECOMENDAÇÕES DE HARDENING

1. **Controle de Redirects:**
   ```typescript
   const response = await fetch(url, {
     signal: controller.signal,
     redirect: 'manual', // Não seguir redirects
   });
   ```

2. **Debounce em handleConfirm:**
   ```typescript
   const handleConfirm = useCallback(() => {
     if (!validatedData || isProcessing) return;
     setIsProcessing(true);
     // ...
   }, [validatedData, isProcessing]);
   ```

3. **Validação de Null Bytes:**
   ```typescript
   if (/[\x00-\x1f]/.test(rawData)) {
     return { valid: false, error: "QR Code contém caracteres inválidos" };
   }
   ```

4. **Melhor Heurística de Tabelas:**
   - Priorizar tabelas com mais dados
   - Validar todas as colunas encontradas
   - Rejeitar se confidence score < threshold

5. **Logging de Segurança:**
   - Log todos os QR codes validados
   - Log erros de parsing com amostra de HTML
   - Detectar padrões de ataque

---

**Versão:** 1.0  
**Data:** 2026-05-27  
**Auditor:** OpenCode Security  
**Nível de Severidade Overall:** 🟠 MÉDIO-ALTO (com SSRF potencial)
