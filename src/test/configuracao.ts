import "@testing-library/jest-dom";

// Polyfill IndexedDB with fake-indexeddb for testing
import "fake-indexeddb/auto";

// AbortSignal.timeout existe no Node 17.3+ e nos navegadores atuais, mas
// NAO no jsdom: sem este polyfill, a API da NFC-e (api/lookup-nfce) fica
// com o tempo esgotado em toda tentativa e o teste da API fica instavel.
if (typeof globalThis.AbortSignal?.timeout !== "function") {
  const sinalComTempo = (ms: number) => {
    const controlador = new AbortController();
    setTimeout(() => controlador.abort(), ms);
    return controlador.signal;
  };
  Object.defineProperty(globalThis.AbortSignal, "timeout", {
    value: sinalComTempo,
    writable: true,
    configurable: true,
  });
}

// Polyfill localStorage para jsdom (undefined em alguns ambientes vitest)
if (typeof globalThis.localStorage === "undefined") {
  const store = new Map<string, string>();
  const storage: Storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, writable: true, configurable: true });
  Object.defineProperty(window, "localStorage", { value: storage, writable: true, configurable: true });
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
