import { obterMapeamentoDeProduto } from "./mapeamentosDeProduto";
import {
  MAPEAMENTO_DE_MARCAS,
  MAPEAMENTO_DE_VARIANTES,
  MAPEAMENTO_DE_UNIDADES,
  PALAVRAS_DE_PARADA,
  TOKENS_DE_RUIDO,
  PADROES_DE_VOLUME,
} from "./constantes";
import { PADRAO_DE_EAN } from "@/servicos/ean/constantes";
import { removerAcentos, removerCaracteresInvisiveis } from "./utilitariosDeTexto";

const NORM_BRAND: Record<string, string> = {};
for (const [k, v] of Object.entries(MAPEAMENTO_DE_MARCAS)) {
  NORM_BRAND[removerAcentos(k.toLowerCase())] = v;
}

const NORM_VARIANT: Array<{ tokens: string[]; canonical: string }> = [];
for (const [alias, canonical] of Object.entries(MAPEAMENTO_DE_VARIANTES)) {
  NORM_VARIANT.push({ tokens: removerAcentos(alias.toLowerCase()).split(" "), canonical });
}
NORM_VARIANT.sort((a, b) => b.tokens.length - a.tokens.length || b.tokens.join("").length - a.tokens.join("").length);

// Padrões já ancorados uma única vez: o `resolveVolumeTokens` criava um
// `new RegExp` por padrão × token (até ~150 compilações por nome).
const PADROES_DE_VOLUME_ANCORADOS = PADROES_DE_VOLUME.map((vp) => ({
  valor: vp.value,
  ancorado: new RegExp(`^${vp.pattern.source}$`, vp.pattern.flags),
}));

function resolveVolumeTokens(tokens: string[]): { volume: string; cleaned: string[] } {
  const ehVolumeCompleto = (token: string): boolean =>
    !!token && PADROES_DE_VOLUME_ANCORADOS.some((vp) => vp.ancorado.test(token));

  for (let i = 0; i < tokens.length; i++) {
    for (const vp of PADROES_DE_VOLUME_ANCORADOS) {
      const matchSingle = vp.ancorado.exec(tokens[i]);
      if (matchSingle) {
        return {
          volume: vp.valor(matchSingle),
          cleaned: [...tokens.slice(0, i), ...tokens.slice(i + 1)],
        };
      }
    }
    // Par "5" + "kg": só quando o próximo token ainda NÃO é um volume
    // completo; sem isso, "1" + "5kg" casaria como "15kg".
    const next = tokens[i + 1] ?? "";
    if (next && !ehVolumeCompleto(next)) {
      const pair = `${tokens[i]}${next}`;
      for (const vp of PADROES_DE_VOLUME_ANCORADOS) {
        const matchPair = vp.ancorado.exec(pair);
        if (matchPair) {
          return {
            volume: vp.valor(matchPair),
            cleaned: [...tokens.slice(0, i), ...tokens.slice(i + 2)],
          };
        }
      }
    }
  }
  return { volume: "", cleaned: tokens };
}

export interface ProdutoNormalizado {
  marca: string;
  produto: string;
  variante: string;
  volume: string;
  nomeCanonico: string;
  fingerprint: string;
  categoryId?: string;
  categoryLabel?: string;
}

export function normalizarNomeDeProdutoSincrono(rawName: string): ProdutoNormalizado {
  let texto = removerCaracteresInvisiveis(rawName);
  texto = removerAcentos(texto.toLowerCase());
  texto = texto.replace(/[^\w\s]/g, " ");
  texto = texto.replace(/\s+/g, " ").trim();

  let tokens = texto.split(" ").filter(Boolean);

  if (tokens.length > 0 && PADRAO_DE_EAN.test(tokens[0])) {
    tokens = tokens.slice(1);
  }

  let marca = "";
  for (let i = 0; i < tokens.length - 1; i++) {
    const twoWord = `${tokens[i]} ${tokens[i + 1]}`;
    if (NORM_BRAND[twoWord]) {
      marca = NORM_BRAND[twoWord];
      tokens = [...tokens.slice(0, i), ...tokens.slice(i + 2)];
      break;
    }
  }
  if (!marca) {
    for (let i = 0; i < tokens.length; i++) {
      if (NORM_BRAND[tokens[i]]) {
        marca = NORM_BRAND[tokens[i]];
        tokens = [...tokens.slice(0, i), ...tokens.slice(i + 1)];
        break;
      }
    }
  }

  let variante = "";
  for (const { tokens: aliasTokens, canonical } of NORM_VARIANT) {
    if (aliasTokens.length === 1) {
      const indice = tokens.findIndex((t) => t === aliasTokens[0]);
      if (indice >= 0) {
        variante = canonical;
        tokens.splice(indice, 1);
        break;
      }
    } else {
      for (let i = 0; i <= tokens.length - aliasTokens.length; i++) {
        let match = true;
        for (let j = 0; j < aliasTokens.length; j++) {
          if (tokens[i + j] !== aliasTokens[j]) { match = false; break; }
        }
        if (match) {
          variante = canonical;
          tokens.splice(i, aliasTokens.length);
          break;
        }
      }
      if (variante) break;
    }
  }

  const { volume, cleaned: afterVolume } = resolveVolumeTokens(tokens);
  tokens = afterVolume;

  tokens = tokens.filter((t) => {
    if (PALAVRAS_DE_PARADA.has(t)) return false;
    if (TOKENS_DE_RUIDO.has(t)) return false;
    if (MAPEAMENTO_DE_UNIDADES[t]) return false;
    return true;
  });

  tokens = tokens.filter((t) => t.length >= 2);

  const produto = tokens.join(" ");
  const nomeCanonico = [marca, produto, variante, volume].filter(Boolean).join(" ");
  const fingerprint = ["v1", marca || "x", produto || "x", variante || "x", volume || "x"].join("__");

  return { marca, produto, variante, volume, nomeCanonico, fingerprint };
}

export function montarFingerprintAPartirDeComponentes(components: {
  marca: string;
  produto: string;
  variante: string;
  volume: string;
}): string {
  return ["v1", components.marca || "x", components.produto || "x", components.variante || "x", components.volume || "x"]
    .join("__");
}

export async function normalizarNomeDeProduto(rawName: string): Promise<ProdutoNormalizado> {
  if (!rawName || typeof rawName !== "string") {
    return { marca: "", produto: "", variante: "", volume: "", nomeCanonico: "", fingerprint: "" };
  }

  const mapped = await obterMapeamentoDeProduto(rawName);
  if (mapped) {
    return {
      marca: "",
      produto: mapped.displayName,
      variante: "",
      volume: "",
      nomeCanonico: mapped.displayName,
      fingerprint: montarFingerprintAPartirDeComponentes({ marca: "", produto: mapped.displayName, variante: "", volume: "" }),
      categoryId: mapped.categoryId,
      categoryLabel: mapped.categoryLabel,
    };
  }

  return normalizarNomeDeProdutoSincrono(rawName);
}
