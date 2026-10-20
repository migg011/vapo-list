import type { RegistroDoHistorico } from '@/tipos';

const RETROSPECTIVA_PADRAO = 3;
const OCORRENCIAS_MINIMAS = 2;
const RAZAO_MAXIMA_DE_VARIACAO = 0.6;

interface IndiceDeHistorico {
  meses: RegistroDoHistorico[];
  mapaDePalavras: Map<string, Ocorrencia[]>;
}

interface Ocorrencia {
  nome: string;
  quantidade: number;
  idDoMes: string;
}

let cacheDoIndice: { chave: string; indice: IndiceDeHistorico } | null = null;

function construirIndice(historico: RegistroDoHistorico[], retrospectiva: number): IndiceDeHistorico {
  const ordenados = [...historico].sort((a, b) => (a.id > b.id ? -1 : 1));
  const recentes = ordenados.slice(0, retrospectiva);
  const mapaDePalavras = new Map<string, Ocorrencia[]>();

  for (const mes of recentes) {
    for (const item of mes.items) {
      if (item.status !== 'bought' && item.status !== 'pending') continue;
      if (!item.name || item.qty < 1) continue;

      const normalizado = item.name.toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (normalizado.length < 2) continue;

      for (const parte of normalizado.split(/\s+/)) {
        if (parte.length < 2) continue;
        let ocorrencias = mapaDePalavras.get(parte);
        if (!ocorrencias) {
          ocorrencias = [];
          mapaDePalavras.set(parte, ocorrencias);
        }
        ocorrencias.push({ nome: item.name, quantidade: item.qty, idDoMes: mes.id });
      }
    }
  }

  return { meses: recentes, mapaDePalavras };
}

function obterIndice(historico: RegistroDoHistorico[], retrospectiva: number): IndiceDeHistorico {
  const chave = `${retrospectiva}:${historico.length}:${historico[0]?.id ?? ''}`;
  if (cacheDoIndice && cacheDoIndice.chave === chave) return cacheDoIndice.indice;
  const indice = construirIndice(historico, retrospectiva);
  cacheDoIndice = { chave, indice };
  return indice;
}

function encontrarCoincidencias(
  fingerprint: string,
  historico: RegistroDoHistorico[],
  retrospectiva: number,
): Ocorrencia[] {
  if (!fingerprint || historico.length === 0) return [];

  const indice = obterIndice(historico, retrospectiva);
  const partes = fingerprint.split('__').filter(Boolean);
  if (partes.length === 0) return [];

  const vistas = new Set<string>();
  const coincidencias: Ocorrencia[] = [];

  for (const parte of partes) {
    if (parte.length < 2) continue;
    const ocorrencias = indice.mapaDePalavras.get(parte);
    if (!ocorrencias) continue;

    for (const ocorrencia of ocorrencias) {
      const chave = `${ocorrencia.idDoMes}::${ocorrencia.nome}`;
      if (vistas.has(chave)) continue;
      vistas.add(chave);
      coincidencias.push(ocorrencia);
    }
  }

  return coincidencias;
}

export function calcularSugestaoDeQuantidade(
  fingerprint: string,
  historico: RegistroDoHistorico[],
  retrospectiva: number = RETROSPECTIVA_PADRAO,
): number | null {
  if (!fingerprint || historico.length < OCORRENCIAS_MINIMAS) return null;

  const coincidencias = encontrarCoincidencias(fingerprint, historico, retrospectiva);
  if (coincidencias.length < OCORRENCIAS_MINIMAS) return null;

  const quantidades = coincidencias.map((c) => c.quantidade);
  if (quantidades.length === 0) return null;

  const frequencias = new Map<number, number>();
  for (const quantidade of quantidades) {
    frequencias.set(quantidade, (frequencias.get(quantidade) ?? 0) + 1);
  }

  let frequenciaMaxima = 0;
  let valorDaModa = quantidades[0];
  let contagemDaModa = 0;

  for (const [valor, contagem] of frequencias) {
    if (contagem > frequenciaMaxima) {
      frequenciaMaxima = contagem;
      valorDaModa = valor;
      contagemDaModa = contagem;
    }
  }

  if (contagemDaModa < OCORRENCIAS_MINIMAS) return null;

  const valoresDistintos = new Set(quantidades);
  if (valoresDistintos.size > 1) {
    const ordenados = [...quantidades].sort((a, b) => a - b);
    const mediana = ordenados[Math.floor(ordenados.length / 2)];
    const desvioMaximo = Math.max(...quantidades.map((q) => Math.abs(q - mediana)));
    if (mediana > 0 && desvioMaximo / mediana > RAZAO_MAXIMA_DE_VARIACAO) {
      return null;
    }
  }

  return valorDaModa;
}
