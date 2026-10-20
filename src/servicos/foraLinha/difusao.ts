const CHANNEL_NAME = 'vapolist-offline-queue';
const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export interface MensagemDeDifusao {
  type: 'committed' | 'enqueued';
  path: string;
  deduplicationKey?: string;
  timestamp: number;
  tabId: string;
}

type BroadcastListener = (msg: MensagemDeDifusao) => void;
const listeners = new Set<BroadcastListener>();

let channel: BroadcastChannel | null = null;
let isAvailable = false;

function openChannel(): void {
  if (channel) return;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    isAvailable = true;
    channel.onmessage = (event: MessageEvent<MensagemDeDifusao>) => {
      const msg = event.data;
      if (msg.tabId === TAB_ID) return;
      for (const fn of listeners) {
        try { fn(msg); } catch { /* erro do listener */ }
      }
    };
  } catch {
    isAvailable = false;
    channel = null;
  }
}

export function difundirEscrita(msg: Omit<MensagemDeDifusao, 'tabId'>): void {
  if (!isAvailable) openChannel();
  if (!channel) return;
  try {
    channel.postMessage({ ...msg, tabId: TAB_ID });
  } catch { /* a difusao falha silenciosamente */ }
}

export function aoReceberDifusao(fn: BroadcastListener): () => void {
  if (!isAvailable) openChannel();
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function obterIdDaAbaDeDifusao(): string {
  return TAB_ID;
}
