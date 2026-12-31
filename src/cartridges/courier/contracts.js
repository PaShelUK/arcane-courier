export const WARM_UP_S = 180; // contracts open after the warm-up, so nobody sprints on cold legs

/**
 * One small target per shift, set around the rider's own usual cadence. Time adds up over the shift
 * and is never taken away, so easing off to recover costs nothing.
 */
export function pickContract(ridesSoFar, usualRpm) {
  const usual = Math.min(Math.max(Math.round(usualRpm / 5) * 5, 55), 95);
  const list = [
    { lo: usual + 5, minutes: 3 },
    { lo: usual - 5, hi: usual + 5, minutes: 8 },
    { lo: usual + 15, minutes: 1 },
    { lo: 50, hi: 65, minutes: 4, climb: true },
    { lo: usual, minutes: 12 },
    { lo: usual + 10, minutes: 2 },
  ];
  const c = { hi: Infinity, climb: false, ...list[ridesSoFar % list.length] };
  c.target = c.hi === Infinity ? `${c.lo}+ RPM` : `${c.lo} to ${c.hi} RPM`;
  c.call = c.climb
    ? `Contract: knob up, ${c.target}, ${c.minutes} minutes.`
    : `Contract: ${c.minutes} ${c.minutes === 1 ? 'minute' : 'minutes'} at ${c.target}.`;
  return c;
}
