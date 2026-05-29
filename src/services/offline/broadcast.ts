const CHANNEL_NAME = 'vapolist-offline-queue';
const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export interface OfflineBroadcastMessage {
  type: 'committed' | 'enqueued';
  path: string;
  deduplicationKey?: string;
  timestamp: number;
  tabId: string;
}

type BroadcastListener = (msg: OfflineBroadcastMessage) => void;
const listeners = new Set<BroadcastListener>();

let channel: BroadcastChannel | null = null;
let isAvailable = false;

function openChannel(): void {
  if (channel) return;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    isAvailable = true;
    channel.onmessage = (event: MessageEvent<OfflineBroadcastMessage>) => {
      const msg = event.data;
      if (msg.tabId === TAB_ID) return;
      for (const fn of listeners) {
        try { fn(msg); } catch { /* listener error */ }
      }
    };
  } catch {
    isAvailable = false;
    channel = null;
  }
}

export function broadcastWrite(msg: Omit<OfflineBroadcastMessage, 'tabId'>): void {
  if (!isAvailable) openChannel();
  if (!channel) return;
  try {
    channel.postMessage({ ...msg, tabId: TAB_ID });
  } catch { /* broadcast silently fails */ }
}

export function onBroadcast(fn: BroadcastListener): () => void {
  if (!isAvailable) openChannel();
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getBroadcastTabId(): string {
  return TAB_ID;
}
