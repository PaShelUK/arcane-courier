import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsc, parseHeartRate, CrankCounter } from '../src/shell/parsers.js';
import { Telemetry, zoneFromBpm } from '../src/shell/telemetry.js';
import { SaveBank, parseSave } from '../src/shell/save.js';

const view = (...bytes) => new DataView(Uint8Array.from(bytes).buffer);

test('CSC packets: crank only, wheel + crank, wheel only', () => {
  assert.deepEqual(parseCsc(view(2, 0x10, 0x01, 0x00, 0x04)), { revs: 272, time: 1024 });
  assert.deepEqual(parseCsc(view(3, 9, 9, 9, 9, 9, 9, 5, 0, 0, 8)), { revs: 5, time: 2048 });
  assert.equal(parseCsc(view(1, 9, 9, 9, 9, 9, 9)), null);
});

test('heart rate: uint8, uint16, no contact', () => {
  assert.equal(parseHeartRate(view(0, 142)), 142);
  assert.equal(parseHeartRate(view(1, 0x2c, 0x01)), 300);
  assert.equal(parseHeartRate(view(0, 0)), null);
});

test('RPM survives both 16-bit counters wrapping', () => {
  const c = new CrankCounter();
  let revs = 65534, time = 65000;
  for (let ms = 0; ms <= 6000; ms += 1000) {
    c.push({ revs: revs & 0xffff, time: time & 0xffff }, ms);
    revs += 1; time += 1024 * 0.8; // 75 rpm
  }
  assert.ok(Math.abs(c.read(6000) - 75) < 0.5, `got ${c.rpm}`);
});

test('RPM holds for 3 s of repeats, then drops to 0, and resumes cleanly', () => {
  const c = new CrankCounter();
  c.push({ revs: 0, time: 0 }, 0);
  c.push({ revs: 1, time: 1024 }, 1000);
  c.push({ revs: 2, time: 2048 }, 2000);
  assert.equal(c.read(4900), 60);
  c.push({ revs: 2, time: 2048 }, 4950);
  assert.equal(c.read(5100), 0);
  // 100 s later: the event clock has wrapped, so the first new packet must not produce a figure.
  c.push({ revs: 3, time: (2048 + 100 * 1024) & 0xffff }, 102000);
  assert.equal(c.read(102000), 0);
  c.push({ revs: 4, time: (2048 + 101 * 1024) & 0xffff }, 103000);
  assert.equal(c.read(103000), 60);
});

test('a sensor counter reset does not spike RPM', () => {
  const c = new CrankCounter();
  c.push({ revs: 500, time: 0 }, 0);
  c.push({ revs: 501, time: 1024 }, 1000);
  c.push({ revs: 502, time: 2048 }, 2000);
  c.push({ revs: 0, time: 10 }, 3000);
  assert.equal(c.read(3000), 60);
});

test('telemetry: time scale, smoothing, coasting, zones without heart rate', () => {
  const t = new Telemetry();
  t.sim = { rpm: 95, bpm: 150, hrOn: false };
  t.timeScale = 15;
  let s = t.sample(0.1, 180, 0);
  assert.equal(s.dt, 1.5);
  assert.ok(s.isCoasting && s.smoothedRpm < 10);
  for (let i = 0; i < 200; i++) s = t.sample(0.1, 180, 0);
  assert.equal(s.bpm, null);
  assert.equal(s.hrZone, 4);
  assert.equal(s.isCoasting, false);
  assert.equal(zoneFromBpm(162, 180), 5);
});

test('a paired cadence sensor silences the simulator, and stale heart rate falls back', () => {
  const t = new Telemetry();
  t.sim = { rpm: 100, bpm: 150, hrOn: true };
  t.cadence = new CrankCounter();
  assert.equal(t.sample(0.1, 180, 0).rpm, 0);
  assert.equal(t.sample(0.1, 180, 0).bpm, null);
  t.hr = { bpm: 140, at: 0 };
  assert.equal(t.sample(0.1, 180, 5000).bpm, 140);
  assert.equal(t.sample(0.1, 180, 11000).bpm, null);
});

test('save bank round-trips, keeps unreadable data, rejects foreign files, ignores desk earnings', () => {
  const m = new Map();
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const summary = { completedDrops: 1, onTimeDrops: 1, brassMarksEarned: 10, distanceKm: 5, trophiesUnlocked: ['x'] };
  const bank = new SaveBank(storage);
  bank.recordShift(summary, { minutes: 30, plannedMinutes: 30, desk: true });
  assert.equal(bank.data.brassMarks, 0);
  bank.recordShift(summary, { minutes: 30, plannedMinutes: 30, desk: false });
  const again = new SaveBank(storage);
  assert.equal(again.data.brassMarks, 10);
  assert.equal(again.data.history.length, 2);
  assert.deepEqual(parseSave(again.export()), again.data);
  assert.throws(() => parseSave('{"version":1}'));
  m.set('night-shift-bank', 'garbage');
  new SaveBank(storage);
  assert.equal(m.get('night-shift-bank.unreadable'), 'garbage');
});
