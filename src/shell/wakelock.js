let wanted = false;
let lock = null;

async function acquire() {
  try {
    lock = await navigator.wakeLock.request('screen');
    if (!wanted) await lock.release(); // the shift ended while the request was in flight
    return true;
  } catch {
    return false;
  }
}

// The browser drops the lock whenever the page is hidden, so take it again on return.
globalThis.document?.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible') acquire();
});

/** Resolves false when the device refused, so the caller can warn the rider. */
export function keepAwake() {
  wanted = true;
  return acquire();
}

export function letSleep() {
  wanted = false;
  lock?.release();
  lock = null;
}
