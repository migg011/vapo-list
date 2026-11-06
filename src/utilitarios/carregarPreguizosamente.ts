import { lazy } from 'react';

const RETRY_KEY = 'pwa_retry';

export function shouldReloadAfterModuleFailure(error: unknown): boolean {
  if (!navigator.onLine) return false;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('Loading chunk') ||
    msg.includes('dynamically imported module') ||
    msg.includes('ChunkLoadError')
  );
}

export async function loadModule<T>(importModule: () => Promise<T>): Promise<T> {
  try {
    return await importModule();
  } catch (error) {
    if (navigator.onLine) throw error;
    // React memoriza uma promessa rejeitada. Aguardamos a reconexão para
    // que um modal carregado em segundo plano continue disponível depois.
    await new Promise<void>((resolve) => {
      window.addEventListener('online', () => resolve(), { once: true });
    });
    return importModule();
  }
}

export function carregarPreguizosamente<TProps>(
  importFn: () => Promise<{ default: (props: TProps) => React.ReactNode }>,
): React.LazyExoticComponent<(props: TProps) => React.ReactNode> {
  return lazy(async () => {
    try {
      return await loadModule(importFn);
    } catch (error) {
      if (shouldReloadAfterModuleFailure(error) && !sessionStorage.getItem(RETRY_KEY)) {
        sessionStorage.setItem(RETRY_KEY, '1');
        window.location.reload();
      }
      throw error;
    }
  });
}
