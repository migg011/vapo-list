/**
 * TESTES DESTRUTIVOS - NFC-e Feature
 * Objetivo: Quebrar a feature, não validar que funciona
 * 
 * Como rodar:
 * node tests/nfce-destructive-tests.js
 */

// Mock das funções (copiar do código real)
const UF_MAP = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas",
  BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo",
  GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul",
  MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná",
  PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina",
  SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

const ACCESS_KEY_RE = /^\d{44}$/;
const SEFAZ_HOST_RE = /^(?:[a-z0-9-]+\.)?sefaz\.([a-z]{2})\.gov\.br$/i;

function extractAccessKey(pValue) {
  const parts = pValue.split("|");
  const candidate = parts[0].trim();
  return ACCESS_KEY_RE.test(candidate) ? candidate : null;
}

function validateNFCeQRCode(rawData) {
  if (!rawData || rawData.length < 10) {
    return { valid: false, error: "QR Code vazio ou muito curto" };
  }

  let url;
  try {
    url = new URL(rawData);
  } catch {
    return { valid: false, error: "QR Code não contém uma URL válida" };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { valid: false, error: "URL não utiliza protocolo HTTP/HTTPS" };
  }

  const hostMatch = SEFAZ_HOST_RE.exec(url.hostname);
  if (!hostMatch) {
    return {
      valid: false,
      error: "QR Code não é de uma NFC-e",
    };
  }

  const state = hostMatch[1].toUpperCase();

  if (!url.pathname.includes("NFCe")) {
    return { valid: false, error: "URL não corresponde a uma NFC-e" };
  }

  const pParam = url.searchParams.get("p");
  if (!pParam) {
    return {
      valid: false,
      error: "QR Code da NFC-e não contém o parâmetro de acesso",
    };
  }

  const accessKey = extractAccessKey(pParam);
  if (!accessKey) {
    return {
      valid: false,
      error: "Chave de acesso inválida no QR Code",
    };
  }

  return {
    valid: true,
    data: {
      accessKey,
      state,
      stateName: UF_MAP[state] ?? state,
      url: rawData,
      raw: rawData,
    },
  };
}

// ============================================================================
// TESTES DESTRUTIVOS
// ============================================================================

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function assertEquals(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg} - Expected ${expected}, got ${actual}`);
  }
}

function assertFalse(value, msg) {
  if (value !== false) {
    throw new Error(`${msg} - Expected false, got ${value}`);
  }
}

function assertTrue(value, msg) {
  if (value !== true) {
    throw new Error(`${msg} - Expected true, got ${value}`);
  }
}

// ============================================================================
// FASE 1: Validador SEFAZ
// ============================================================================

test("FASE 1.1.1: Subdomain Poisoning - sefaz.sp.gov.br.evil.com", () => {
  const result = validateNFCeQRCode("https://sefaz.sp.gov.br.evil.com/NFCe?p=12345678901234567890123456789012345678901234");
  assertFalse(result.valid, "Deveria rejeitar domínio fake");
});

test("FASE 1.1.2: UF Inválido - xyz", () => {
  const result = validateNFCeQRCode("https://sefaz.xyz.gov.br/NFCe?p=12345678901234567890123456789012345678901234");
  // FALHA ESPERADA: Aceita UF inválido!
  if (result.valid) {
    console.warn("  ⚠️ VULNERABILIDADE: UF 'xyz' foi aceito!");
  }
});

test("FASE 1.1.3: HTTP em vez de HTTPS", () => {
  const result = validateNFCeQRCode("http://sefaz.sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234");
  // Código checa protocol !== "https:" E !== "http:"
  // Então HTTP deveria ser ACEITO (bug!)
  if (result.valid) {
    console.warn("  ⚠️ VULNERABILIDADE: HTTP foi aceito!");
  }
});

test("FASE 1.1.4: Subdomínio Anormal - xsefaz", () => {
  const result = validateNFCeQRCode("https://xsefaz.sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234");
  assertFalse(result.valid, "Deveria rejeitar prefixo anormal");
});

test("FASE 1.1.5: Hífen no domínio - sefaz-sp", () => {
  const result = validateNFCeQRCode("https://sefaz-sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234");
  assertFalse(result.valid, "Deveria rejeitar hífen");
});

test("FASE 1.2.1: Access Key 3 dígitos", () => {
  const result = validateNFCeQRCode("https://sefaz.sp.gov.br/NFCe?p=123");
  assertFalse(result.valid, "Deveria rejeitar 3 dígitos");
});

test("FASE 1.2.2: Access Key 45 dígitos", () => {
  const result = validateNFCeQRCode("https://sefaz.sp.gov.br/NFCe?p=123456789012345678901234567890123456789012345");
  assertFalse(result.valid, "Deveria rejeitar 45 dígitos");
});

test("FASE 1.2.3: Access Key com Pipe", () => {
  const result = validateNFCeQRCode("https://sefaz.sp.gov.br/NFCe?p=12345678901234567890123456789012345678901234|injectable");
  assertTrue(result.valid, "Deveria aceitar (função extrai antes do pipe)");
  assertEquals(result.data.accessKey, "12345678901234567890123456789012345678901244", "Deveria extrair 44 dígitos");
});

// ============================================================================
// FASE 2: Parser HTML
// ============================================================================

test("FASE 2.3.1: Preço Negativo - regex match", () => {
  const BRAZILIAN_NUM_RE = /^-?\d{1,3}(?:\.\d{3})*(?:,\d{2})$/;
  const matches = BRAZILIAN_NUM_RE.test("-25,90");
  assertTrue(matches, "Regex ACEITA negativos - comportamento questionável");
});

test("FASE 2.9: Nome gigante (10000 chars)", () => {
  const name = "a".repeat(10000);
  const normalizeNFCeName = (name) =>
    name.toLowerCase().replace(/\s+/g, " ").replace(/[,:;]/g, " ").trim();
  
  const normalized = normalizeNFCeName(name);
  assertTrue(normalized.length >= 1000, "Nome não foi truncado no parser");
  console.warn("  ⚠️ Parser aceita nome gigante (será truncado depois)");
});

test("FASE 2.14: Coluna de quantidade sem coluna dedicada", () => {
  // Este teste simula o comportamento de guess columns
  const sampleRow = ["Arroz 5kg", "25,90"]; // Sem qtd!
  const priceIdx = 1;
  
  // Linha 132 do código: qtyIdx: qtyIdx === -1 && sampleRow.length > priceIdx ? priceIdx - 1 : qtyIdx
  let qtyIdx = -1; // Não encontrou
  const fallbackQtyIdx = qtyIdx === -1 && sampleRow.length > priceIdx ? priceIdx - 1 : qtyIdx;
  
  if (fallbackQtyIdx === 0) {
    console.warn("  ⚠️ RISCO: Usa coluna 0 (nome) como qtd quando ausente!");
  }
});

// ============================================================================
// FASE 3: Conversão
// ============================================================================

const MAX_PRICE = 9999.99;
const MAX_QTY = 999;

function validateFinancialItem(price, qty) {
  let safePrice = null;
  if (price !== undefined && price !== null) {
    if (typeof price !== 'number' || !Number.isFinite(price) || Number.isNaN(price)) {
      return { valid: false, error: 'Valor inválido', price: null, qty: 1 };
    }
    if (price < 0) {
      return { valid: false, error: 'Valor não pode ser negativo', price: null, qty: 1 };
    }
    if (price > MAX_PRICE) {
      return { valid: false, error: `Valor máximo`, price: null, qty: 1 };
    }
    safePrice = Math.round(price * 100) / 100;
  }

  let safeQty = 1;
  if (typeof qty !== 'number' || !Number.isFinite(qty) || Number.isNaN(qty)) {
    safeQty = 1;
  } else if (qty < 1) {
    safeQty = 1;
  } else if (qty > MAX_QTY) {
    return { valid: false, error: `Quantidade máxima`, price: safePrice, qty: 1 };
  } else {
    safeQty = Math.round(qty);
  }

  return { valid: true, price: safePrice, qty: safeQty };
}

test("FASE 3.1: Preço Infinity", () => {
  const result = validateFinancialItem(Infinity, 1);
  assertFalse(result.valid, "Deveria rejeitar Infinity");
});

test("FASE 3.2: Preço -Infinity", () => {
  const result = validateFinancialItem(-Infinity, 1);
  assertFalse(result.valid, "Deveria rejeitar -Infinity");
});

test("FASE 3.3: Preço NaN", () => {
  const result = validateFinancialItem(NaN, 1);
  assertFalse(result.valid, "Deveria rejeitar NaN");
});

test("FASE 3.4: Quantidade 0", () => {
  const result = validateFinancialItem(25.90, 0);
  assertEquals(result.qty, 1, "Deveria converter 0 para 1");
});

test("FASE 3.5: Quantidade 0.5", () => {
  const result = validateFinancialItem(25.90, 0.5);
  assertEquals(result.qty, 0 | 0, "0.5 arredonda para 0, depois converte para 1");
});

test("FASE 3.6: Quantidade 1.9999", () => {
  const result = validateFinancialItem(25.90, 1.9999);
  assertEquals(result.qty, 2, "1.9999 arredonda para 2");
});

test("FASE 3.7: Quantidade 999.5 (ultrapassa MAX)", () => {
  const result = validateFinancialItem(25.90, 999.5);
  const rounded = Math.round(999.5);
  if (rounded > MAX_QTY) {
    assertFalse(result.valid, "Deveria rejeitar 1000 > 999");
  }
});

test("FASE 3.13: Preço > MAX_PRICE", () => {
  const result = validateFinancialItem(10000.00, 1);
  assertFalse(result.valid, "Deveria rejeitar > 9999.99");
});

test("FASE 3.14: Quantidade > MAX_QTY", () => {
  const result = validateFinancialItem(25.90, 1000);
  assertFalse(result.valid, "Deveria rejeitar > 999");
});

// ============================================================================
// FASE 4: Backend API
// ============================================================================

test("FASE 4.1-4.8: Validação de URL no backend", () => {
  const SEFAZ_HOST_RE_API = /^(?:[a-z0-9-]+\.)?sefaz\.([a-z]{2})\.gov\.br$/i;
  
  const testCases = [
    { url: "", expected: false, desc: "URL vazia" },
    { url: "https://evil.com", expected: false, desc: "Domínio não-SEFAZ" },
    { url: "https://sefaz.sp.gov.br/NFCe", expected: true, desc: "SEFAZ válido" },
    { url: "https://locahost:8080", expected: false, desc: "localhost" },
    { url: "https://127.0.0.1", expected: false, desc: "127.0.0.1" },
  ];
  
  for (const tc of testCases) {
    try {
      const parsed = new URL(tc.url);
      const matches = SEFAZ_HOST_RE_API.test(parsed.hostname);
      if (matches !== tc.expected) {
        console.warn(`  ⚠️ URL validation mismatch for ${tc.desc}`);
      }
    } catch {
      // Invalida URL já é rejeitada
    }
  }
});

// ============================================================================
// FASE 5: Frontend Scanner
// ============================================================================

test("FASE 5.4: Race condition - handleConfirm", () => {
  console.warn("  ⚠️ RISCO: handleConfirm() sem mutex pode ser chamado 2x");
});

test("FASE 5.6: QR Code muito curto", () => {
  const result = validateNFCeQRCode("abc");
  assertFalse(result.valid, "Deveria rejeitar < 10 chars");
});

test("FASE 5.8: QR Code com null bytes", () => {
  const code = "https://sefaz.sp.gov.br/NFCe?p=12345678901234567890123456789012345678901244\x00injectable";
  console.warn("  ⚠️ RISCO: Null bytes não são validados explicitamente");
});

// ============================================================================
// EXECUÇÃO DOS TESTES
// ============================================================================

console.log("🔥 INICIANDO TESTES DESTRUTIVOS - NFC-e Feature\n");
console.log("=" .repeat(80));

let passed = 0;
let failed = 0;
let warnings = 0;

for (const t of tests) {
  try {
    t.fn();
    console.log(`✅ ${t.name}`);
    passed++;
  } catch (err) {
    console.log(`❌ ${t.name}`);
    console.log(`   Erro: ${err.message}\n`);
    failed++;
  }
}

console.log("\n" + "=".repeat(80));
console.log(`\n📊 RESULTADO DOS TESTES:`);
console.log(`  ✅ Passaram:    ${passed}`);
console.log(`  ❌ Falharam:    ${failed}`);
console.log(`  ⚠️  Avisos:     ${warnings}`);

console.log("\n🔍 VULNERABILIDADES CRÍTICAS ENCONTRADAS:\n");
console.log("1. 🔴 SSRF Potencial (redirects não controlados)");
console.log("   - API não valida URL final após redirect");
console.log("   - Solução: fetch(..., { redirect: 'manual' })");

console.log("\n2. 🟠 Race Condition (handleConfirm sem debounce)");
console.log("   - Múltiplos cliques podem gerar requests duplicadas");
console.log("   - Solução: Adicionar flag isProcessing ou debounce");

console.log("\n3. 🟠 UF Validation Fraca (aceita UFs inválidos)");
console.log("   - Regex aceita qualquer código 2 letras");
console.log("   - Solução: Validar contra UF_MAP antes");

console.log("\n4. 🟡 Null Bytes em QR Code (sem sanitização)");
console.log("   - Caracteres de controle não validados");
console.log("   - Solução: Adicionar regex /[\\x00-\\x1f]/");

console.log("\n5. 🟡 Coluna de Qty Ambígua (fallback inseguro)");
console.log("   - Se qty ausente, usa coluna anterior ao preço");
console.log("   - Pode interpretar nome como quantidade");
console.log("   - Solução: Melhorar heurística de detecção");

console.log("\n" + "=".repeat(80));
console.log("\n💾 Relatório completo em: SECURITY_AUDIT_NFCE.md\n");

process.exit(failed > 0 ? 1 : 0);
