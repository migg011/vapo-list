import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadModule, shouldReloadAfterModuleFailure } from '../carregarPreguizosamente';

afterEach(() => { vi.restoreAllMocks(); });

describe('Recuperação de módulos após falha de conexão', () => {
  it('mantém a aplicação aberta quando um módulo falha sem conexão', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(shouldReloadAfterModuleFailure(new Error('Failed to fetch dynamically imported module'))).toBe(false);
  });
  it('não recarrega por uma falha de rede comum', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    expect(shouldReloadAfterModuleFailure(new Error('Failed to fetch'))).toBe(false);
    expect(shouldReloadAfterModuleFailure(new Error('Failed to fetch dynamically imported module'))).toBe(true);
  });
  it('aguarda a reconexão antes de repetir a importação pendente', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const importer = vi.fn().mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ default: 'loaded' });
    const loading = loadModule(importer);
    await Promise.resolve();
    expect(importer).toHaveBeenCalledTimes(1);
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await expect(loading).resolves.toEqual({ default: 'loaded' });
    expect(importer).toHaveBeenCalledTimes(2);
  });
});
