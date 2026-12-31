// Ride statistics and progress. Everything on the log screen is worked out from the saved history,
// so changing an achievement's rule later never strands or loses anything.

const DAY_MS = 86400000;
const HARD_ZONE = 3;
const SETTLE_S = 300; // pulse lags effort, so the first minutes say little about fitness
const BAND_MIN_S = 180;

/** Accumulates one ride from the telemetry stream. */
export class RideStats {
  #s = { pedalS: 0, revs: 0, peakRpm: 0, bpmS: 0, beats: 0, peakBpm: 0, hardS: 0, totalS: 0, bands: {} };

  add({ smoothedRpm, bpm, hrZone, isCoasting, dt }) {
    const s = this.#s;
    s.totalS += dt;
    s.peakRpm = Math.max(s.peakRpm, smoothedRpm);
    if (!isCoasting) {
      s.pedalS += dt;
      s.revs += (smoothedRpm / 60) * dt;
      if (hrZone >= HARD_ZONE) s.hardS += dt;
    }
    if (bpm) {
      s.bpmS += dt;
      s.beats += (bpm / 60) * dt;
      s.peakBpm = Math.max(s.peakBpm, bpm);
      if (!isCoasting && s.totalS > SETTLE_S) {
        const band = (s.bands[Math.floor(smoothedRpm / 10) * 10] ??= { s: 0, beats: 0 });
        band.s += dt;
        band.beats += (bpm / 60) * dt;
      }
    }
  }

  /** Average cadence leaves out coasting. Pulse figures are null when no monitor was sending. */
  result() {
    const s = this.#s;
    return {
      pedalMinutes: s.pedalS / 60,
      hardMinutes: s.hardS / 60,
      avgRpm: s.pedalS ? (s.revs * 60) / s.pedalS : 0,
      peakRpm: s.peakRpm,
      avgBpm: s.bpmS ? (s.beats * 60) / s.bpmS : null,
      peakBpm: s.peakBpm || null,
      // Average pulse in each 10 RPM band held for at least three minutes, e.g. { 70: 134 }.
      pulseAt: Object.fromEntries(Object.entries(s.bands).filter(([, b]) => b.s >= BAND_MIN_S).map(([rpm, b]) => [rpm, (b.beats * 60) / b.s])),
    };
  }
}

const dayOf = (date) => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
const weekOf = (date) => Math.floor((dayOf(date) + 3) / 7); // weeks start on Monday
const finished = (r) => r.minutes >= r.plannedMinutes - 0.05;
const total = (rides, key) => rides.reduce((sum, r) => sum + (r[key] ?? 0), 0);

function byWeek(rides) {
  const weeks = new Map();
  for (const r of rides) {
    const w = weekOf(new Date(r.endedAt));
    if (!weeks.has(w)) weeks.set(w, []);
    weeks.get(w).push(r);
  }
  return weeks;
}

/** Minutes ridden in each of the last `count` weeks, oldest first; the last entry is this week. */
export function weeklyMinutes(rides, count, now = new Date()) {
  const weeks = byWeek(rides);
  return Array.from({ length: count }, (_, i) => total(weeks.get(weekOf(now) - count + 1 + i) ?? [], 'minutes'));
}

function longestWeekRun(weeks) {
  let best = 0, run = 0, last = null;
  for (const w of [...weeks].sort((a, b) => a - b)) {
    run = w - 1 === last ? run + 1 : 1;
    last = w;
    best = Math.max(best, run);
  }
  return best;
}

/** Times a finished shift beat the farthest earlier shift of the same length. */
function personalBests(rides) {
  const best = {};
  let count = 0;
  for (const r of rides.filter(finished)) {
    if (best[r.plannedMinutes] && r.distanceKm > best[r.plannedMinutes]) count++;
    best[r.plannedMinutes] = Math.max(best[r.plannedMinutes] ?? 0, r.distanceKm);
  }
  return count;
}

function longestGapDays(rides) {
  const days = rides.map((r) => dayOf(new Date(r.endedAt))).sort((a, b) => a - b);
  return days.reduce((most, d, i) => (i ? Math.max(most, d - days[i - 1]) : 0), 0);
}

/** Pulse at the cadence band the rider uses most, ride by ride. Falling at similar resistance means getting fitter. */
export function pulseTrend(rides, count = 12) {
  const bands = {};
  for (const r of rides) for (const [rpm, bpm] of Object.entries(r.pulseAt ?? {})) (bands[rpm] ??= []).push({ bpm, endedAt: r.endedAt });
  const [rpm, points] = Object.entries(bands).sort((a, b) => b[1].length - a[1].length)[0] ?? [0, []];
  return { rpm: Number(rpm), points: points.slice(-count) };
}

/** Average cadence of the last five rides, for setting targets that fit this rider. */
export function usualRpm(rides) {
  const recent = rides.filter((r) => r.avgRpm).slice(-5);
  return recent.length ? total(recent, 'avgRpm') / recent.length : 70;
}

export const finishedCount = (rides) => rides.filter(finished).length;

const max = (list) => Math.max(0, ...list);

/** They reward turning up and steady effort. None can be lost, and none punishes a missed day. */
export function achievements(rides) {
  const weeks = [...byWeek(rides).values()];
  const done = rides.filter(finished);
  return [
    ['First Night Out', 'Finish a shift', done.length, 1],
    ['Three-Night Week', 'Ride 3 times in one week', max(weeks.map((w) => w.length)), 3],
    ['Regular on the Rota', 'Ride every week for 4 weeks', longestWeekRun(byWeek(rides).keys()), 4],
    ['Guild Standard', 'Ride 150 minutes in one week', max(weeks.map((w) => total(w, 'minutes'))), 150],
    ['Back on Shift', 'Return after 10 days away', longestGapDays(rides) >= 10 ? 1 : 0, 1],
    ['Beat the Old Route', 'Go farther than your best at that length', personalBests(rides), 1],
    ['Steady Legs', 'Average 70 RPM over a full shift', max(done.map((r) => r.avgRpm ?? 0)), 70],
    ['Stoke the Furnace', 'Spend 20 minutes in zone 3 or above in one ride', max(rides.map((r) => r.hardMinutes ?? 0)), 20],
    ['Good as Your Word', 'Complete 5 contracts', rides.filter((r) => r.contractDone).length, 5],
    ['The Long Haul', 'Finish a 60-minute shift', max(done.map((r) => r.plannedMinutes)), 60],
    ['Thousand-Minute Courier', 'Ride 1,000 minutes in all', total(rides, 'minutes'), 1000],
  ].map(([name, how, have, need]) => ({ name, how, have: Math.min(have, need), need, earned: have >= need - 0.05 }));
}

/** One line for the end of a ride: how it compared with the last finished shift of the same length. */
export function compareWithLast(rides) {
  const ride = rides.at(-1);
  const last = rides.slice(0, -1).findLast((r) => finished(r) && r.plannedMinutes === ride.plannedMinutes);
  if (!finished(ride) || !last) return '';
  const diff = ride.distanceKm - last.distanceKm;
  if (Math.abs(diff) < 0.05) return `Level with your last ${ride.plannedMinutes}.`;
  return diff > 0
    ? `${diff.toFixed(1)} km farther than your last ${ride.plannedMinutes}.`
    : `Your last ${ride.plannedMinutes} went ${(-diff).toFixed(1)} km farther.`;
}
