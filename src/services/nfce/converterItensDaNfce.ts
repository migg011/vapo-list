import { categorizarParaId, CATEGORIA_DE_RESERVA } from "../categorizacao/categorizador";
import { validateFinancialItem } from "@/utils/validation/validateItemName";
import { inferirValoresFinanceiros } from "@/services/financeiro/invariantes";
import type { ProdutoDaNfce } from "./tipos";
import type { ParsedItem } from "@/lib/parseSimpleList";
import { deduplicarPorChave, removerHtml } from "./utilitarios";
import { chaveDeDeduplicacaoDaNfce } from "./normalizarNomeDaNfce";
import { sanitizeProductName } from "@/utils/sanitizeProductName";
import { funcionalidadeEstaAtiva } from "../semantico/bandeirasDeFuncionalidade";
import { normalizarNomeDeProduto } from "../semantico/normalizador";
import { buscarSemantica, registrarAPartirDoBruto } from "../semantico/dicionario";

import { registrarMetricaSemantica } from "../semantico/metricas";
import { CATEGORIAS_PADRAO } from "@/constants/categories";
import { atualizarOuInserirEntrada } from "../semantico/dicionario";
import { salvarMapeamentoDeProduto } from "../semantico/mapeamentosDeProduto";

const EAN_RE = /^\d{8,14}$/;

function sanitizeRawName(raw: string): string {
  return removerHtml(raw)
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildRawPrices(unitPrice: unknown, totalPrice: unknown): number[] {
  const prices: number[] = [];
  if (typeof unitPrice === "number" && Number.isFinite(unitPrice)) {
    prices.push(unitPrice);
  }
  if (
    totalPrice !== undefined &&
    totalPrice !== null &&
    typeof totalPrice === "number" &&
    Number.isFinite(totalPrice)
  ) {
    prices.push(totalPrice);
  }
  return prices;
}

export async function converterItensDaNfce(items: ProdutoDaNfce[]): Promise<ParsedItem[]> {
  const normalized = items.map((item) => ({
    ...item,
    rawName: sanitizeRawName(item.name),
    name: sanitizeProductName(item.name),
  }));

  const validItems = normalized.filter(
    (item) => item.name.length >= 2
  );

  const deduped = deduplicarPorChave(validItems, (item) =>
    chaveDeDeduplicacaoDaNfce(item.name)
  );

  const useSemantic = funcionalidadeEstaAtiva("HABILITAR_PIPELINE_SEMANTICO");

  function extractEan(rawName: string): string | undefined {
    const firstToken = rawName.split(/\s+/)[0];
    if (firstToken && EAN_RE.test(firstToken)) return firstToken;
    return undefined;
  }

  async function registerEanMapping(ean: string, productName: string): Promise<void> {
    try {
      const lookup = await buscarSemantica(productName);
      if (lookup.acerto && lookup.entrada) {
        if (!lookup.entrada.eans) lookup.entrada.eans = [];
        if (!lookup.entrada.eans.includes(ean)) {
          lookup.entrada.eans = [...lookup.entrada.eans, ean];
          atualizarOuInserirEntrada(lookup.entrada);
        }
      }
    } catch {
      // non-critical
    }
  }

  const result: ParsedItem[] = [];

  for (const item of deduped) {
    const rawName = (item as ProdutoDaNfce & { rawName: string }).rawName;
    const ean = extractEan(rawName);

    if (ean) {
      registerEanMapping(ean, item.name);
    }

    // Negative prices (discounts, taxes, service charges): pass through directly
    // without validation, so they contribute correctly to the receipt total.
    if (
      (item.price !== undefined && item.price !== null && Number.isFinite(item.price) && item.price < 0) ||
      (item.totalPrice !== undefined && item.totalPrice !== null && Number.isFinite(item.totalPrice) && item.totalPrice < 0 &&
       (item.price === undefined || item.price === null))
    ) {
      const effectivePrice = item.price ?? item.totalPrice!;
      const catId = categorizarParaId(item.name);
      result.push({
        name: item.name,
        rawName,
        ean,
        qty: 1,
        price: effectivePrice,
        totalPrice: effectivePrice,
        rawPrices: [effectivePrice],
        categoryId: catId,
      });
      continue;
    }

    const validation = validateFinancialItem(
      item.price ?? undefined,
      item.qty
    );
    if (!validation.valid) continue;

    const rawPrices = buildRawPrices(item.price, item.totalPrice);

    const inferred = inferirValoresFinanceiros({
      name: item.name,
      qty: validation.qty,
      rawPrices,
      price: validation.price ?? undefined,
      preferirInferenciaDeTotal: true,
    });

    const categoryId = categorizarParaId(item.name);

    let canonicalName = item.name;
    let displayName = item.name;
    let resolvedCategoryId = categoryId;
    let resolvedCategoryLabel = CATEGORIAS_PADRAO.find((c) => c.id === categoryId)?.name ?? CATEGORIA_DE_RESERVA;
    let semantic: ParsedItem["semantic"] | undefined = undefined;

    if (useSemantic) {
      try {
        const normalized = await normalizarNomeDeProduto(item.name);
        if (normalized && normalized.nomeCanonico) {
          canonicalName = normalized.nomeCanonico;
          // Exibição separa número da unidade e a minúscula ("5 kg");
          // o canonical permanece compacto ("5kg") para o fingerprint estável.
          displayName = sanitizeProductName(canonicalName);
          if (normalized.categoryId) {
            resolvedCategoryId = normalized.categoryId;
            resolvedCategoryLabel = normalized.categoryLabel ?? resolvedCategoryLabel;
          }
        }
      } catch {
        registrarMetricaSemantica("pipeline:normalize:error");
      }

      const lookup = await buscarSemantica(canonicalName).catch(() => ({ acerto: false, entrada: null, fingerprint: "" }));

      if (lookup.acerto && lookup.entrada) {
        if (ean && (!lookup.entrada.eans || !lookup.entrada.eans.includes(ean))) {
          if (!lookup.entrada.eans) lookup.entrada.eans = [];
          lookup.entrada.eans = [...lookup.entrada.eans, ean];
          atualizarOuInserirEntrada(lookup.entrada);
        }
        registrarMetricaSemantica("pipeline:hit", { fingerprint: lookup.fingerprint });
      } else {
        const catLabel = CATEGORIAS_PADRAO.find((c) => c.id === categoryId)?.name ?? CATEGORIA_DE_RESERVA;
        const entrada = registrarAPartirDoBruto(canonicalName, categoryId, catLabel, "heuristic", false);
        if (ean) {
          if (!entrada.eans) entrada.eans = [];
          if (!entrada.eans.includes(ean)) {
            entrada.eans = [...entrada.eans, ean];
            atualizarOuInserirEntrada(entrada);
          }
        }
        registrarMetricaSemantica("pipeline:miss:registered", { fingerprint: lookup.fingerprint });
      }

      // Persistir mapeamento rawName → displayName + category no product_mappings
      // para que normalizedName() encontre cache completo no próximo processamento
      if (displayName && displayName !== item.name) {
        salvarMapeamentoDeProduto(item.name, displayName, resolvedCategoryId, resolvedCategoryLabel).catch(() => {});
      }

      semantic = {
        canonicalFingerprint: "",
        canonicalName,
        displayName,
        categoryLabel: resolvedCategoryLabel,
        source: "heuristic",
        normalizerVersion: "1.0.0",
      };
    }

    result.push({
      name: displayName !== item.name ? displayName : item.name,
      rawName,
      ean,
      qty: inferred.quantidade,
      price: inferred.precoUnitario ?? validation.price ?? undefined,
      totalPrice: inferred.totalPrice ?? undefined,
      rawPrices,
      financialConfidence: inferred.confianca ?? undefined,
      financialIntegrity: inferred.corrigido
        ? {
            corrected: true,
            reason: inferred.motivo ?? "OK",
            originalUnitPrice: item.price,
            originalTotalPrice: item.totalPrice,
            invariantApplied: inferred.invarianteAplicada,
          }
        : undefined,
      categoryId: resolvedCategoryId,
      semantic,
    });
  }

  return result;
}
