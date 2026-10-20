import { gerarFingerprintComoTexto } from '../fingerprint';
import { funcionalidadeEstaAtiva } from '../bandeirasDeFuncionalidade';
import { deduplicarCandidatos } from './deduplicacao';
import { obterEntradaDaCamada1 } from '../dicionario';
import type { CandidatoSemantico } from './tipos';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';

const TAMANHO_MINIMO_DO_NOME = 2;

export function coletarCandidatosSemanticos(
  nomesAnalisados: Array<{ rawName: string; categoryId: string }>,
): CandidatoSemantico[] {
  if (!funcionalidadeEstaAtiva('HABILITAR_PIPELINE_SEMANTICO')) return [];

  const candidatos: CandidatoSemantico[] = [];
  const agora = Date.now();

  for (const { rawName, categoryId } of nomesAnalisados) {
    if (!rawName || rawName.length < TAMANHO_MINIMO_DO_NOME) continue;

    const fingerprint = gerarFingerprintComoTexto(rawName);
    if (!fingerprint) continue;

    // Guarda — estado estável: item já registrado no dicionário L1
    if (obterEntradaDaCamada1(fingerprint)) continue;

    candidatos.push({
      rawName,
      fingerprint,
      categoryId,
      source: 'manual_parse',
      createdAt: agora,
    });
  }

  return deduplicarCandidatos(candidatos);
}

export function anexarSituacaoSemantica(
  rawName: string,
  _categoryId: string,
): ItemAnalisado['semantic'] {
  if (!funcionalidadeEstaAtiva('HABILITAR_PIPELINE_SEMANTICO')) return undefined;

  const fingerprint = gerarFingerprintComoTexto(rawName);
  if (!fingerprint) return undefined;

  return {
    status: 'local',
    fingerprint,
    rawName,
    source: 'manual_parse',
  };
}
