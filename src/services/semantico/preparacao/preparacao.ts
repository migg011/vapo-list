import { gerarFingerprintComoTexto } from '../fingerprint';
import { funcionalidadeEstaAtiva } from '../bandeirasDeFuncionalidade';
import { deduplicarCandidatos } from './deduplicacao';
import { agendarHidratacaoSemantica, hidratacaoEstaPendente, marcarHidratacaoComoPendente } from './hidratacao';
import { obterEntradaDaCamada1 } from '../dicionario';
import type { CandidatoSemantico, ItemParseadoComSituacao } from './tipos';

const MIN_NAME_LENGTH = 2;

export function coletarCandidatosSemanticos(
  parsedNames: Array<{ rawName: string; categoryId: string }>,
): CandidatoSemantico[] {
  if (!funcionalidadeEstaAtiva('ENABLE_SEMANTIC_PIPELINE')) return [];

  const candidates: CandidatoSemantico[] = [];
  const now = Date.now();

  for (const { rawName, categoryId } of parsedNames) {
    if (!rawName || rawName.length < MIN_NAME_LENGTH) continue;

    const fingerprint = gerarFingerprintComoTexto(rawName);
    if (!fingerprint) continue;

    // Guarda 1 — estado estável: item já registrado no dicionário L1
    if (obterEntradaDaCamada1(fingerprint)) continue;

    // Guarda 2 — tarefa em andamento: item já na fila de hidratação pendente
    if (hidratacaoEstaPendente(fingerprint)) continue;
    marcarHidratacaoComoPendente(fingerprint);

    candidates.push({
      rawName,
      fingerprint,
      categoryId,
      source: 'manual_parse',
      createdAt: now,
    });
  }

  const deduplicated = deduplicarCandidatos(candidates);
  return deduplicated;
}

export function anexarSituacaoSemantica(
  rawName: string,
  _categoryId: string,
): ItemParseadoComSituacao['semantic'] {
  if (!funcionalidadeEstaAtiva('ENABLE_SEMANTIC_PIPELINE')) return undefined;

  const fingerprint = gerarFingerprintComoTexto(rawName);
  if (!fingerprint) return undefined;

  return {
    status: 'local',
    fingerprint,
    rawName,
    source: 'manual_parse',
  };
}

export async function hidratarTodosOsCandidatos(candidates: CandidatoSemantico[]): Promise<void> {
  if (candidates.length === 0) return;
  if (!funcionalidadeEstaAtiva('ENABLE_SEMANTIC_PIPELINE')) return;

  const tarefas = candidates.map(c => {
    if (c.rawName && c.fingerprint) {
      const expectedFp = gerarFingerprintComoTexto(c.rawName);
      if (expectedFp !== c.fingerprint) {
        console.warn("[FP MISMATCH]", c.rawName, c.fingerprint, expectedFp);
      }
    }
    return {
      rawName: c.rawName,
      fingerprint: c.fingerprint,
      categoryId: c.categoryId,
      eligibleAt: c.createdAt,
    };
  });

  await agendarHidratacaoSemantica(tarefas);
}
