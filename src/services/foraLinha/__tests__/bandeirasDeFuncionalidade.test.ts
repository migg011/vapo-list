import { describe, it, expect, beforeEach } from 'vitest';
import {
  funcionalidadeOfflineEstaAtiva,
  definirBandeiraOffline,
  obterTodasAsBandeirasOffline,
  reiniciarBandeirasOffline,
} from '../bandeirasDeFuncionalidade';

describe('featureFlags', () => {
  beforeEach(() => {
    reiniciarBandeirasOffline();
  });

  it('as bandeiras críticas iniciam ligadas', () => {
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_FILA_OFFLINE')).toBe(true);
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_AGENDADOR_DE_REPRODUCAO')).toBe(true);
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_COALESCING_DE_ESCRITAS')).toBe(true);
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_RECONCILIACAO')).toBe(true);
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_VERIFICACAO_DE_CONEXAO')).toBe(true);
  });

  it('HABILITAR_METRICAS_DE_ESCRITA inicia ligada', () => {
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_METRICAS_DE_ESCRITA')).toBe(true);
  });

  it('define e obtém', () => {
    definirBandeiraOffline('HABILITAR_FILA_OFFLINE', true);
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_FILA_OFFLINE')).toBe(true);
  });

  it('bandeira inexistente devolve falso', () => {
    expect(funcionalidadeOfflineEstaAtiva('NOT_EXISTS')).toBe(false);
  });

  it('getAllOfflineFlags retorna copia', () => {
    const flags = obterTodasAsBandeirasOffline();
    expect(flags.HABILITAR_FILA_OFFLINE).toBe(true);
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_FILA_OFFLINE')).toBe(true);
  });

  it('reset restaura defaults', () => {
    definirBandeiraOffline('HABILITAR_FILA_OFFLINE', false);
    definirBandeiraOffline('HABILITAR_METRICAS_DE_ESCRITA', false);
    reiniciarBandeirasOffline();
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_FILA_OFFLINE')).toBe(true);
    expect(funcionalidadeOfflineEstaAtiva('HABILITAR_METRICAS_DE_ESCRITA')).toBe(true);
  });
});
