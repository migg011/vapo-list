type Listener = (newVersion: string) => void;

class VersionCheckService {
  private currentVersion: string | null = null;
  private pollingTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<Listener>();
  private lastNotifiedVersion: string | null = null;
  private checking = false;

  private readonly INTERVAL_MS = 5 * 60 * 1000;

  init(version: string) {
    if (this.currentVersion !== null) return;
    this.currentVersion = version;
    this.poll();
    this.pollingTimer = setInterval(() => this.poll(), this.INTERVAL_MS);
  }

  private async poll() {
    if (this.checking) return;
    if (!navigator.onLine) return;

    this.checking = true;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      const remote = data.version;

      if (remote !== this.currentVersion && remote !== this.lastNotifiedVersion) {
        this.lastNotifiedVersion = remote;
        this.listeners.forEach((fn) => fn(remote));
      }
    } catch {
      // offline / network error — fail silently
    } finally {
      this.checking = false;
    }
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  destroy() {
    if (this.pollingTimer !== null) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
    this.listeners.clear();
    this.currentVersion = null;
    this.lastNotifiedVersion = null;
  }

  get isPolling() {
    return this.pollingTimer !== null;
  }

  getCurrentVersion() {
    return this.currentVersion;
  }
}

export const versionCheckService = new VersionCheckService();
