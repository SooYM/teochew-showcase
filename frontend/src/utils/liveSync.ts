/**
 * Zero-flicker real-time sync across tabs (BroadcastChannel + localStorage fallback)
 * and across devices (visibility-aware background silent polling + window focus refresh).
 */
export type SyncScope = 'bootstrap' | 'booths' | 'gallery' | 'registrations' | 'attendance' | 'member' | 'all';

const CHANNEL_NAME = 'teochew_live_sync_v1';
const STORAGE_KEY = 'teochew_live_sync_ping';

interface SyncPacket {
  scope: SyncScope;
  ts: number;
}

let channel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return channel;
}

export function inferSyncScopeFromUrl(url: string): SyncScope {
  const u = url.toLowerCase();
  if (u.includes('/booth')) return 'booths';
  if (u.includes('/event-photo') || u.includes('/gallery')) return 'gallery';
  if (u.includes('/attendance')) return 'attendance';
  if (u.includes('/member') || u.includes('/representative')) return 'member';
  if (u.includes('/registration') || u.includes('/delegate')) return 'registrations';
  if (u.includes('/admin/settings') || u.includes('/admin/catalog') || u.includes('/admin/affiliates')) return 'bootstrap';
  if (u.includes('/admin/')) return 'all';
  return 'all';
}

export function emitLiveSync(scope: SyncScope = 'all'): void {
  if (typeof window === 'undefined') return;
  const packet: SyncPacket = { scope, ts: Date.now() };
  // 1. Same-tab instant notification
  window.dispatchEvent(new CustomEvent<SyncPacket>('teochew:live-sync', { detail: packet }));
  // 2. Cross-tab BroadcastChannel instant notification
  try {
    getChannel()?.postMessage(packet);
  } catch {
    // ignore
  }
  // 3. Cross-tab localStorage fallback (Safari / older browsers)
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(packet));
  } catch {
    // ignore
  }
}

/**
 * Subscribes a view to instant cross-tab sync events + silent background polling when visible.
 * Returns a cleanup function.
 */
export function subscribeLiveSync(
  scopes: ReadonlyArray<SyncScope>,
  onSync: () => void,
  pollIntervalMs = 8000
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let lastRun = 0;
  const trigger = () => {
    if (document.visibilityState !== 'visible') return;
    const now = Date.now();
    if (now - lastRun < 600) return; // debounce rapid burst mutations
    lastRun = now;
    onSync();
  };

  const matchesScope = (incoming?: SyncScope) =>
    !incoming || incoming === 'all' || scopes.includes('all') || scopes.includes(incoming);

  const onLocalEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<SyncPacket>).detail;
    if (matchesScope(detail?.scope)) trigger();
  };

  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue) as SyncPacket;
      if (matchesScope(parsed?.scope)) trigger();
    } catch {
      trigger();
    }
  };

  const bc = getChannel();
  const onChannelMsg = (ev: MessageEvent<SyncPacket>) => {
    if (matchesScope(ev.data?.scope)) trigger();
  };

  const onFocusOrVisible = () => {
    if (document.visibilityState === 'visible') trigger();
  };

  window.addEventListener('teochew:live-sync', onLocalEvent);
  window.addEventListener('storage', onStorage);
  window.addEventListener('focus', onFocusOrVisible);
  document.addEventListener('visibilitychange', onFocusOrVisible);
  bc?.addEventListener('message', onChannelMsg);

  const timerId =
    pollIntervalMs > 0
      ? window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            onSync();
          }
        }, pollIntervalMs)
      : null;

  return () => {
    window.removeEventListener('teochew:live-sync', onLocalEvent);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('focus', onFocusOrVisible);
    document.removeEventListener('visibilitychange', onFocusOrVisible);
    bc?.removeEventListener('message', onChannelMsg);
    if (timerId !== null) window.clearInterval(timerId);
  };
}
