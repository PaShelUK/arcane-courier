const KEY = 'night-shift-bank';

const fresh = () => ({
  version: 1,
  profile: { maxHr: 180 },
  brassMarks: 0,
  unlockedDistricts: [],
  activeUpgrades: [],
  trophies: [],
  history: [],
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
    && s.history.every((h) => h && !Number.isNaN(Date.parse(h.endedAt)) && isCount(h.minutes) && isCount(h.distanceKm));
  if (!ok) throw new Error('That file is not a Night-Shift backup.');
  return s;
}

export class SaveBank {
  data = fresh();
  persistent = true;

  constructor(storage) {
    try {
      this.storage = storage ?? localStorage;
      const text = this.storage.getItem(KEY);
      if (!text) return;
      try {
        this.data = parseSave(text);
      } catch {
        this.storage.setItem(`${KEY}.unreadable`, text); // keep it recoverable rather than overwrite it
      }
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

  /** Desk test rides are logged but earn nothing, so testing never inflates real progress. */
  recordShift(summary, { minutes, plannedMinutes, desk }) {
    this.data.history.push({ ...summary, endedAt: new Date().toISOString(), minutes, plannedMinutes, desk });
    if (!desk) {
      this.data.brassMarks += summary.brassMarksEarned;
      this.data.trophies = [...new Set([...this.data.trophies, ...summary.trophiesUnlocked])];
    }
    this.write();
  }
}
