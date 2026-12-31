// Pure BLE payload parsing, kept free of browser APIs so it can be tested in Node.

const CRANK_IDLE_MS = 3000;
const MAX_PLAUSIBLE_RPM = 220;

/** CSC Measurement (0x2A5B). Returns null when the packet carries no crank data. */
export function parseCsc(view) {
  const flags = view.getUint8(0);
  if (!(flags & 0b10)) return null;
  const at = 1 + (flags & 0b01 ? 6 : 0); // wheel data (uint32 + uint16) comes first when present
  return { revs: view.getUint16(at, true), time: view.getUint16(at + 2, true) };
}

/** Heart Rate Measurement (0x2A37). A reading of 0 means no skin contact, so it becomes null. */
export function parseHeartRate(view) {
  const bpm = view.getUint8(0) & 1 ? view.getUint16(1, true) : view.getUint8(1);
  return bpm || null;
}

/** Turns successive crank packets into RPM. Holds the last RPM for 3 s without new revolutions, then 0. */
export class CrankCounter {
  rpm = 0;
  #last = null;
  #movedAt = -Infinity;

  push({ revs, time }, nowMs) {
    const prev = this.#last;
    this.#last = { revs, time };
    if (!prev || prev.revs === revs) return;
    // The event clock wraps every 64 s, so after a stop the gap is ambiguous: start from a new baseline.
    const resuming = nowMs - this.#movedAt > CRANK_IDLE_MS;
    this.#movedAt = nowMs;
    if (resuming) return;
    const dRevs = (revs - prev.revs) & 0xffff;
    const dTime = (time - prev.time) & 0xffff;
    if (!dTime) return;
    const rpm = (dRevs * 1024 * 60) / dTime;
    if (rpm <= MAX_PLAUSIBLE_RPM) this.rpm = rpm; // larger means the sensor restarted its counters
  }

  read(nowMs) {
    if (nowMs - this.#movedAt > CRANK_IDLE_MS) this.rpm = 0;
    return this.rpm;
  }
}
