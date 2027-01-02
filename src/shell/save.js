// These keep the game's first name: renaming them would strand every saved ride.
const KEY = 'night-shift-bank';
const RIDE_KEY = 'night-shift-ride-in-progress';
const MIN_MINUTES = 1; // shorter than this is a false start, not a ride
const STATS = ['pedalMinutes', 'hardMinutes', 'avgRpm', 'peakRpm', 'avgBpm', 'peakBpm'];

const fresh = () => ({
  version: 1,
  profile: { maxHr: 180, spokenCalls: true },
  brassMarks: 0,
  unlockedDistricts: [],
  activeUpgrades: [],
  trophies: [],
  history: [],
  ghosts: {}, // latest finished ride per shift length, as distance traces
});

const isStrings = (a) => Array.isArray(a) && a.every((x) => typeof x === 'string');
const isCount = (n) => Number.isFinite(n) && n >= 0;

/** Backups come from files a person picked, so check the shape before trusting one. */
export function parseSave(text) {
  const s = JSON.parse(text);
  const ok = s?.version === 1
    && s.profile?.maxHr >= 100 && s.profile.maxHr <= 230
    && isCount(s.brassMarks)
    && isStrings(s.unlockedDistricts) && isStrings(s.activeUpgrades) && isStrings(s.trophies)
    && Array.isArray(s.history)
    && s.history.every((h) => h && !Number.isNaN(Date.parse(h.endedAt)) && isCount(h.minutes) && isCount(h.distanceKm)
      && isCount(h.plannedMinutes) && STATS.every((k) => h[k] == null || isCount(h[k]))
      && Object.values(h.pulseAt ?? {}).every(isCount))
    && Object.values(s.ghosts ?? {}).every((g) => Array.isArray(g) && g.length > 1 && g.every(isCount));
  if (!ok) throw new Error('That file is not a backup from this game.');
  s.ghosts ??= {}; // backups made before ghosts existed
  s.profile.spokenCalls ??= true;
  return s;
}

/** Desk tests race desk ghosts, so a slider run never becomes the ghost of a real ride. */
export const ghostKey = (minutes, desk) => `${desk ? 'desk-' : ''}${minutes}`;

export class SaveBank {
  data = fresh();
  persistent = true;

  constructor(storage) {
    try {
      this.storage = storage ?? localStorage;
      const text = this.storage.getItem(KEY);
      if (text) {
        try {
          this.data = parseSave(text);
        } catch {
          this.storage.setItem(`${KEY}.unreadable`, text); // keep it recoverable rather than overwrite it
        }
      }
      this.#recoverRide();
    } catch {
      this.persistent = false;
    }
  }

  write() {
    try {
      this.storage.setItem(KEY, this.export());
      this.persistent = true;
    } catch {
      this.persistent = false;
    }
  }

  export() {
    return JSON.stringify(this.data, null, 2);
  }

  import(save) {
    this.data = save;
    this.write();
  }

  /** Call every few seconds during a ride, so one cut off by a flat battery or a closed tab still counts. */
  checkpoint(ride) {
    try {
      this.storage.setItem(RIDE_KEY, JSON.stringify({ ...ride, endedAt: new Date().toISOString() }));
    } catch { /* write() reports blocked storage when the ride ends */ }
  }

  #recoverRide() {
    const text = this.storage.getItem(RIDE_KEY);
    if (!text) return;
    try {
      const { history } = parseSave(JSON.stringify({ ...fresh(), history: [JSON.parse(text)] }));
      if (history[0].minutes >= MIN_MINUTES) {
        this.data.history.push(...history);
        this.write();
      }
    } catch { /* a half-written checkpoint is not worth keeping */ }
    if (this.persistent) this.storage.removeItem(RIDE_KEY);
  }

  /** Desk test rides are logged but earn nothing, so testing never inflates real progress. */
  recordShift(summary, ride, trace) {
    if (ride.minutes < MIN_MINUTES) {
      this.storage?.removeItem(RIDE_KEY);
      return false;
    }
    this.data.history.push({ ...summary, ...ride, endedAt: new Date().toISOString() });
    if (trace) this.data.ghosts[ghostKey(ride.plannedMinutes, ride.desk)] = trace;
    if (!ride.desk) {
      this.data.brassMarks += summary.brassMarksEarned;
      this.data.trophies = [...new Set([...this.data.trophies, ...summary.trophiesUnlocked])];
    }
    this.write();
    if (this.persistent) this.storage.removeItem(RIDE_KEY);
    return true;
  }
}
