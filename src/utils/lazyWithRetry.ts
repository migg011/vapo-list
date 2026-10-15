import { lazy } from 'react';

const RETRY_KEY = 'pwa_retry';

function chunkError(msg: string): boolean {
  return (
    msg.includes('Loading chunk') ||
    msg.includes('dynamically imported module') ||
    msg.includes('Failed to fetch') ||
    msg.includes('ChunkLoadError')
  );
}

export function lazyWithRetry<T extends React.ComponentType<never>>(
  importFn: () => Promise<{ default: T }>,
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importFn();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (chunkError(msg) && !sessionStorage.getItem(RETRY_KEY)) {
        sessionStorage.setItem(RETRY_KEY, '1');
        window.location.reload();
      }
      throw error;
    }
  });
}
