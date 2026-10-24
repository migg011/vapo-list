export interface MetricaSemantica {
  evento: string;
  carimboDeTempo: number;
  detalhes?: Record<string, unknown>;
}

interface ContagemDeFingerprint {
  fingerprint: string;
  contagem: number;
  vistoPorUltimaVez: number;
}

const metricas: MetricaSemantica[] = [];
const MAXIMO_DE_METRICAS = 500;

const contagensDeFingerprint = new Map<string, ContagemDeFingerprint>();

let expurios = 0;
let promocoesParaCamada2 = 0;
let escritasEvitadas = 0;

export function registrarMetricaSemantica(
  evento: string,
  detalhes?: Record<string, unknown>,
): void {
  metricas.push({ evento, carimboDeTempo: Date.now(), detalhes });
  if (metricas.length > MAXIMO_DE_METRICAS) metricas.shift();

  if (evento === "consulta:acerto:l1" || evento === "consulta:acerto:l2" || evento === "consulta:ausencia") {
    if (detalhes?.fingerprint) {
      const fingerprint = detalhes.fingerprint as string;
      const contagemExistente = contagensDeFingerprint.get(fingerprint);
      if (contagemExistente) {
        contagemExistente.contagem++;
        contagemExistente.vistoPorUltimaVez = Date.now();
      } else {
        contagensDeFingerprint.set(fingerprint, {
          fingerprint,
          contagem: 1,
          vistoPorUltimaVez: Date.now(),
        });
      }
    }
  }

  if (evento === "consulta:acerto:l2") promocoesParaCamada2++;
  if (evento === "dicionario:expurgar") expurios++;
  if (evento === "firestore:bloqueio:limite") escritasEvitadas++;
}

// As consultas por EAN (`consulta:ean:*`) são outra via de busca: sem a
// exclusão, elas entravam no denominador sem acerto correspondente no
// numerador, diluindo a taxa da via semântica.
function filtrarConsultasSemanticas(): typeof metricas {
  return metricas.filter(
    (m) => m.evento.startsWith("consulta:") && !m.evento.startsWith("consulta:ean:"),
  );
}

export function obterTaxaDeAcertoSemantico(): number {
  const semanticas = filtrarConsultasSemanticas();
  const acertos = semanticas.filter((m) => m.evento.startsWith("consulta:acerto")).length;
  return semanticas.length === 0 ? 0 : acertos / semanticas.length;
}

export function obterTaxaDeErroSemantico(): number {
  return 1 - obterTaxaDeAcertoSemantico();
}

export function obterTaxaDeAcertoDaCamada1(): number {
  const acertosDaCamada1 = metricas.filter((m) => m.evento === "consulta:acerto:l1").length;
  const semanticas = filtrarConsultasSemanticas();
  return semanticas.length === 0 ? 0 : acertosDaCamada1 / semanticas.length;
}

export function obterFingerprintsPrincipais(limite = 10): ContagemDeFingerprint[] {
  return Array.from(contagensDeFingerprint.values())
    .sort((a, b) => b.contagem - a.contagem)
    .slice(0, limite);
}

export function obterCrescimentoDoDicionario(): number {
  return metricas.filter((m) => m.evento === "dicionario:registrar").length;
}

export function obterRelatorioSemantico() {
  const acertos = metricas.filter((m) => m.evento.startsWith("consulta:acerto")).length;
  const erros = metricas.filter((m) => m.evento === "consulta:ausencia").length;
  const acertosDaCamada1 = metricas.filter((m) => m.evento === "consulta:acerto:l1").length;
  return {
    totalDeMetricas: metricas.length,
    acertos,
    erros,
    acertosDaCamada1,
    crescimentoDoDicionario: obterCrescimentoDoDicionario(),
    fingerprintsPrincipais: obterFingerprintsPrincipais(),
    expurios,
    promocoesParaCamada2,
    escritasEvitadas,
  };
}

export function limparMetricasSemanticas(): void {
  metricas.length = 0;
  contagensDeFingerprint.clear();
  expurios = 0;
  promocoesParaCamada2 = 0;
  escritasEvitadas = 0;
}
