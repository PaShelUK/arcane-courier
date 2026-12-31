import { weeklyMinutes, achievements, pulseTrend } from './shell/log.js';

const WEEKS = 8;
const el = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });
const when = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

function figures(rides) {
  const week = weeklyMinutes(rides, 1)[0];
  const km = rides.reduce((sum, r) => sum + r.distanceKm, 0);
  return [[Math.round(week), 'min this week'], [rides.length, rides.length === 1 ? 'ride in all' : 'rides in all'], [km.toFixed(1), 'km in all']]
    .map(([value, label]) => {
      const p = el('p', 'figure');
      p.append(el('b', '', value), el('span', '', label));
      return p;
    });
}

function weekBars(rides) {
  const minutes = weeklyMinutes(rides, WEEKS);
  const top = Math.max(...minutes, 1);
  return minutes.map((m, i) => {
    const ago = WEEKS - 1 - i;
    const li = el('li', ago ? '' : 'now');
    const bar = el('i', '');
    bar.style.height = `${(m / top) * 100}%`;
    const track = el('span', 'track');
    track.append(el('b', '', m ? Math.round(m) : ''), bar);
    li.append(track, el('span', 'when', ago ? `-${ago}` : 'Now'));
    li.setAttribute('aria-label', `${ago ? `${ago} weeks ago` : 'This week'}: ${Math.round(m)} minutes`);
    return li;
  });
}

const PULSE_MIN_RIDES = 3;

function pulseChart(rides, width) {
  const { rpm, points } = pulseTrend(rides);
  if (points.length < PULSE_MIN_RIDES) return [el('p', '', 'Shows up after three rides with a heart rate monitor.')];
  const beats = points.map((p) => Math.round(p.bpm));
  const [low, high] = [Math.min(...beats), Math.max(...beats)];
  const span = Math.max(high - low, 10); // a couple of beats either way is noise and should look it
  const mid = (low + high) / 2;
  const at = beats.map((b, i) => [24 + (i / (beats.length - 1)) * (width - 48), 90 - ((b - mid) / span) * 90]);
  const make = (tag, attrs, text = '') => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.textContent = text;
    return node;
  };
  const change = beats.at(-1) - beats[0];
  const words = change ? `${Math.abs(change)} BPM ${change < 0 ? 'lower' : 'higher'} than` : 'the same as';
  const svg = make('svg', { role: 'img', 'aria-label': `Pulse at ${rpm} to ${rpm + 9} RPM: ${beats.join(', ')} BPM` });
  svg.append(
    make('polyline', { points: at.map((p) => p.join()).join(' ') }),
    ...at.map(([cx, cy], i) => {
      const dot = make('circle', { cx, cy, r: 5 });
      dot.append(make('title', {}, `${when.format(new Date(points[i].endedAt))}: ${beats[i]} BPM`));
      return dot;
    }),
    ...[0, at.length - 1].map((i) => make('text', { x: at[i][0], y: at[i][1] - 14, 'text-anchor': 'middle' }, beats[i])),
  );
  return [
    el('p', '', `At ${rpm} to ${rpm + 9} RPM, your latest pulse is ${words} ${points.length - 1} rides earlier. Lower means fitter, if you ride at a similar resistance.`),
    svg,
  ];
}

function badges(rides) {
  // Nearest to being earned first: the next one within reach is the reason to ride again.
  return achievements(rides).sort((a, b) => a.earned - b.earned || b.have / b.need - a.have / a.need).map((a) => {
    const li = el('li', a.earned ? 'earned' : '');
    li.append(el('b', '', a.name), el('span', '', a.how));
    if (a.earned) li.append(el('span', 'state', '✓ Earned'));
    else if (a.need > 1) {
      const meter = Object.assign(document.createElement('progress'), { max: a.need, value: a.have });
      meter.setAttribute('aria-label', `${a.name} progress`);
      li.append(meter, el('span', 'state', `${Math.floor(a.have)} of ${a.need}`));
    }
    return li;
  });
}

function rideRow(r) {
  const li = el('li', '');
  const facts = [`${r.distanceKm.toFixed(1)} km`];
  if (r.avgRpm) facts.push(`${Math.round(r.avgRpm)} RPM average`);
  if (r.avgBpm) facts.push(`${Math.round(r.avgBpm)} BPM average, ${Math.round(r.peakBpm)} peak`);
  if (r.contractDone) facts.push('contract complete');
  if (r.hardMinutes >= 1) facts.push(`${Math.round(r.hardMinutes)} min working hard`);
  const short = r.minutes < r.plannedMinutes - 0.05 ? ` of ${r.plannedMinutes}` : '';
  li.append(
    el('b', '', `${when.format(new Date(r.endedAt))}, ${Math.round(r.minutes)}${short} min${r.desk ? ' (desk test)' : ''}`),
    el('span', '', facts.join(' · ')),
  );
  return li;
}

/** Desk tests appear in the ride list, marked, but count towards nothing. */
export function drawLog(root, history) {
  const rides = history.filter((r) => !r.desk);
  const fill = (part, nodes) => root.querySelector(`[data-part=${part}]`).replaceChildren(...nodes);
  fill('figures', figures(rides));
  fill('weeks', weekBars(rides));
  fill('pulse', pulseChart(rides, Math.min(860, innerWidth) - 48));
  fill('badges', badges(rides));
  fill('rides', history.length ? history.toReversed().map(rideRow) : [el('li', '', 'Your first ride will appear here.')]);
}
