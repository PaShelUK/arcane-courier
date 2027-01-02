import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { parseCsc, parseHeartRate, CrankCounter } from '../src/shell/parsers.js';
import { Telemetry, zoneFromBpm } from '../src/shell/telemetry.js';
import { RideStats, weeklyMinutes, achievements, compareWithLast, pulseTrend } from '../src/shell/log.js';
import { pickContract } from '../src/cartridges/courier/contracts.js';
import { chapter, CHAPTER_COUNT, BONUS, PASSED, PASSED_BY, clipName } from '../src/cartridges/courier/story.js';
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
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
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

const ride = (day, over = {}) => ({ endedAt: new Date(2026, 9, day, 20).toISOString(), minutes: 30, plannedMinutes: 30, distanceKm: 10, avgRpm: 65, hardMinutes: 5, ...over });
const earned = (rides) => achievements(rides).filter((a) => a.earned).map((a) => a.name);

test('a ride cut off mid-way is recovered once, with its figures', () => {
  const m = new Map();
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  new SaveBank(storage).checkpoint({ minutes: 12, plannedMinutes: 30, distanceKm: 4, desk: false, avgRpm: 70, avgBpm: null });
  assert.equal(new SaveBank(storage).data.history[0].minutes, 12);
  assert.equal(new SaveBank(storage).data.history.length, 1);
});

test('ride stats leave coasting out of cadence and handle no pulse', () => {
  const s = new RideStats();
  for (let i = 0; i < 60; i++) s.add({ smoothedRpm: 80, bpm: null, hrZone: 3, isCoasting: false, dt: 1 });
  for (let i = 0; i < 60; i++) s.add({ smoothedRpm: 0, bpm: null, hrZone: 1, isCoasting: true, dt: 1 });
  const r = s.result();
  assert.equal(Math.round(r.avgRpm), 80);
  assert.equal(r.pedalMinutes, 1);
  assert.equal(r.hardMinutes, 1);
  assert.equal(r.avgBpm, null);
});

test('weeks start on Monday, across the October clock change', () => {
  // 25 Oct 2026 is a Sunday and the UK clock change; 26 Oct is the Monday after.
  assert.deepEqual(weeklyMinutes([ride(19), ride(25), ride(26)], 3, new Date(2026, 9, 26, 21)), [0, 60, 30]);
});

test('achievements: earned at the right moment, not before', () => {
  assert.deepEqual(earned([]), []);
  assert.deepEqual(earned([ride(1, { minutes: 20 })]), []);
  assert.deepEqual(earned([ride(1)]), ['First Night Out']);
  assert.ok(earned([ride(5), ride(7), ride(9)]).includes('Three-Night Week'));
  assert.ok(!earned([ride(3), ride(4), ride(5)]).includes('Three-Night Week')); // spans two weeks
  assert.ok(earned([ride(1), ride(8), ride(15), ride(22)]).includes('Regular Shift'));
  assert.ok(earned([ride(1), ride(11)]).includes('Back on Shift'));
  assert.ok(earned([ride(1), ride(2, { distanceKm: 10.5 })]).includes('Beat the Old Route'));
  assert.ok(!earned([ride(1), ride(2, { distanceKm: 20, plannedMinutes: 60, minutes: 60 })]).includes('Beat the Old Route'));
  assert.equal(compareWithLast([ride(1), ride(2, { distanceKm: 10.5 })]), '0.5 km farther than your last 30.');
  assert.equal(compareWithLast([ride(1)]), '');
});

test('every spoken line is under ten words, has a known speaker and its own recording', () => {
  const all = [...Object.values(BONUS), ...PASSED, ...PASSED_BY];
  for (let n = 0; n < CHAPTER_COUNT; n++) {
    const { intro, scenes } = chapter(n);
    assert.equal(scenes.length, 6);
    all.push(...intro, ...scenes.flatMap((s) => s.lines));
  }
  for (const { who, words } of all) {
    assert.ok(who, words);
    assert.ok(words.split(/\s+/).length < 10, words);
    const clip = new URL(`../src/cartridges/courier/voices/${clipName({ who, words })}.mp3`, import.meta.url);
    assert.ok(existsSync(clip), `no recording: ${words}`);
  }
  const distinct = new Set(all.map((l) => `${l.who} ${l.words}`));
  assert.equal(new Set(all.map(clipName)).size, distinct.size);
  for (let n = 0; n < 6; n++) for (const rpm of [30, 70, 120]) {
    const c = pickContract(n, rpm);
    assert.ok(c.lo >= 50 && c.lo <= 110 && c.hi > c.lo);
  }
});

test('pulse trend ignores the warm-up and brief spells, and follows the usual cadence', () => {
  const s = new RideStats();
  const go = (secs, rpm, bpm) => { for (let i = 0; i < secs; i++) s.add({ smoothedRpm: rpm, bpm, hrZone: 2, isCoasting: false, dt: 1 }); };
  go(300, 75, 90);
  go(200, 75, 130);
  go(60, 95, 160);
  const { pulseAt } = s.result();
  assert.deepEqual(Object.keys(pulseAt), ['70']);
  assert.equal(Math.round(pulseAt[70]), 130);
  const t = pulseTrend([ride(1, { pulseAt: { 60: 120, 70: 140 } }), ride(2, { pulseAt: { 70: 137 } }), ride(3)]);
  assert.equal(t.rpm, 70);
  assert.deepEqual(t.points.map((p) => p.bpm), [140, 137]);
});

test('ghosts: kept per length, desk apart from real, and old backups still load', () => {
  const m = new Map();
  const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const bank = new SaveBank(storage);
  const summary = { brassMarksEarned: 0, distanceKm: 9, trophiesUnlocked: [] };
  bank.recordShift(summary, { minutes: 30, plannedMinutes: 30, desk: false }, [0, 1, 9]);
  bank.recordShift(summary, { minutes: 30, plannedMinutes: 30, desk: true }, [0, 2]);
  bank.recordShift(summary, { minutes: 5, plannedMinutes: 30, desk: false }, null);
  assert.deepEqual(new SaveBank(storage).data.ghosts, { 30: [0, 1, 9], 'desk-30': [0, 2] });
  const old = JSON.parse(bank.export());
  delete old.ghosts;
  assert.deepEqual(parseSave(JSON.stringify(old)).ghosts, {});
  assert.throws(() => parseSave(JSON.stringify({ ...old, ghosts: { 30: ['x', 'y'] } })));
});
