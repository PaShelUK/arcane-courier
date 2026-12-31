const SMOOTHING_S = 1.2;
const EFFORT_S = 20;
const COAST_BELOW_RPM = 20;
const HR_STALE_MS = 10000;

export function zoneFromBpm(bpm, maxHr) {
  const pct = bpm / maxHr;
  return pct >= 0.9 ? 5 : pct >= 0.8 ? 4 : pct >= 0.7 ? 3 : pct >= 0.6 ? 2 : 1;
}

/** Without heart rate, sustained cadence stands in for effort. It cannot see the resistance knob. */
export function zoneFromRpm(rpm) {
  return rpm >= 105 ? 5 : rpm >= 90 ? 4 : rpm >= 75 ? 3 : rpm >= 55 ? 2 : 1;
}

/**
 * Merges sensors and the desk simulator into the one stream cartridges read.
 * A paired sensor always beats the simulator for its own channel, even while it is reconnecting.
 */
export class Telemetry {
  sim = { rpm: 0, bpm: 110, hrOn: true };
  cadence = null; // CrankCounter once paired
  hr = null; // { bpm, at } once paired
  timeScale = 1;
  #smoothed = 0;
  #effortRpm = 0;

  sample(realDt, maxHr, nowMs = performance.now()) {
    const dt = realDt * this.timeScale;
    const rpm = this.cadence ? this.cadence.read(nowMs) : this.sim.rpm;
    const bpm = this.hr
      ? (nowMs - this.hr.at < HR_STALE_MS ? this.hr.bpm : null)
      : !this.cadence && this.sim.hrOn ? this.sim.bpm : null;

    this.#smoothed += (rpm - this.#smoothed) * (1 - Math.exp(-realDt / SMOOTHING_S));
    if (rpm === 0 && this.#smoothed < 1) this.#smoothed = 0;
    this.#effortRpm += (rpm - this.#effortRpm) * (1 - Math.exp(-dt / EFFORT_S));

    return {
      rpm,
      smoothedRpm: this.#smoothed,
      bpm,
      hrZone: bpm ? zoneFromBpm(bpm, maxHr) : zoneFromRpm(this.#effortRpm),
      isCoasting: this.#smoothed < COAST_BELOW_RPM,
      dt,
    };
  }
}
