import { PONTUACOES_POR_TOKEN, PALAVRAS_DE_PARADA } from './dicionarioDeTokens';
import { PADROES } from './dicionarioDePadroes';
import { tokenizar, normalizarChave } from './normalizador';
import type { ResultadoDaCategorizacao, PontuacaoDaCategoria, PreferenciasDoUsuario } from './tipos';

const CATEGORIA_DE_RESERVA = 'outros';

function resultadoSemCategoria(): ResultadoDaCategorizacao {
  return {
    categoryId: CATEGORIA_DE_RESERVA,
    confianca: 'baixa',
    detectadoAutomaticamente: false,
    daPreferenciaDoUsuario: false,
    pontuacoes: [],
  };
}

export function categorizar(
  nome: string,
  preferenciasDoUsuario?: PreferenciasDoUsuario | null,
): ResultadoDaCategorizacao {
  const nomeNormalizado = normalizarChave(nome);
  if (!nomeNormalizado) {
    return resultadoSemCategoria();
  }

  const tokens = tokenizar(nomeNormalizado);

  // Etapa 1: preferência do usuário prevalece (sinal mais forte)
  const preferencia = preferenciasDoUsuario?.[nomeNormalizado];
  if (preferencia) {
    return {
      categoryId: preferencia.categoryId,
      confianca: 'alta',
      detectadoAutomaticamente: true,
      daPreferenciaDoUsuario: true,
      pontuacoes: [{ categoryId: preferencia.categoryId, pontuacao: 200, motivo: 'preferência do usuário' }],
    };
  }

  // Etapa 2: correspondência de padrões (multi-palavra, alta precisão)
  const totaisPorPadrao: Record<string, number> = {};
  for (const entrada of PADROES) {
    if (entrada.padrao.test(nomeNormalizado)) {
      for (const [catId, pontuacao] of Object.entries(entrada.pontuacoes)) {
        totaisPorPadrao[catId] = (totaisPorPadrao[catId] ?? 0) + pontuacao;
      }
    }
  }

  // Etapa 3: pontuação por token
  const totaisPorToken: Record<string, number> = {};
  for (const token of tokens) {
    if (PALAVRAS_DE_PARADA.has(token)) continue;
    const pontuacoesDoToken = PONTUACOES_POR_TOKEN[token];
    if (!pontuacoesDoToken || pontuacoesDoToken.length === 0) continue;
    for (const entrada of pontuacoesDoToken) {
      totaisPorToken[entrada.categoryId] = (totaisPorToken[entrada.categoryId] ?? 0) + entrada.pontuacao;
    }
  }

  // Etapa 4: combinação — padrões valem o dobro dos tokens
  const pontuacoesCombinadas: Record<string, number> = { ...totaisPorToken };
  for (const [catId, pontuacao] of Object.entries(totaisPorPadrao)) {
    pontuacoesCombinadas[catId] = (pontuacoesCombinadas[catId] ?? 0) + pontuacao * 2;
  }

  if (Object.keys(pontuacoesCombinadas).length === 0) {
    return resultadoSemCategoria();
  }

  // Etapa 5: escolhe a vencedora
  const pontuacoes: PontuacaoDaCategoria[] = Object.entries(pontuacoesCombinadas)
    .map(([categoryId, pontuacao]) => ({ categoryId, pontuacao, motivo: '' }))
    .sort((a, b) => b.pontuacao - a.pontuacao);

  const vencedora = pontuacoes[0];

  let confianca: ResultadoDaCategorizacao['confianca'];
  if (vencedora.pontuacao >= 150) confianca = 'alta';
  else if (vencedora.pontuacao >= 70) confianca = 'media';
  else confianca = 'baixa';

  return {
    categoryId: vencedora.categoryId,
    confianca,
    detectadoAutomaticamente: !preferencia,
    daPreferenciaDoUsuario: false,
    pontuacoes: pontuacoes.slice(0, 5),
  };
}

export function categorizarParaId(
  nome: string,
  preferenciasExistentes?: PreferenciasDoUsuario | null,
): string {
  return categorizar(nome, preferenciasExistentes).categoryId;
}

export { CATEGORIA_DE_RESERVA };
