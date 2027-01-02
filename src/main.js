import { Timer } from 'three';
import { Telemetry } from './shell/telemetry.js';
import { pairCadence, pairHeartRate } from './shell/bluetooth.js';
import { SaveBank, parseSave, ghostKey } from './shell/save.js';
import { keepAwake, letSleep } from './shell/wakelock.js';
import { RideStats, achievements, compareWithLast, usualRpm, finishedCount } from './shell/log.js';
import { drawLog } from './logscreen.js';
import { sampleRides, sampleGhost } from './sample.js';
import { mount, TRACE_STEP_S } from './cartridges/courier/index.js';

const $ = (id) => document.getElementById(id);
const bank = new SaveBank();
const telemetry = new Telemetry();
const cartridge = mount($('view'));
const timer = new Timer();
timer.connect(document); // no time jump after the tab was hidden

const CHECKPOINT_S = 10;

let ride = null; // { plannedMinutes, elapsed, desk, stats, checkpointIn, trace } during a shift
const sensors = { cadence: 'none', hr: 'none' };

// --- Menu ---------------------------------------------------------------

function showBank() {
  const rides = bank.data.history.filter((h) => !h.desk);
  const km = rides.reduce((sum, h) => sum + h.distanceKm, 0);
  $('bank').textContent = rides.length
    ? `${rides.length} ${rides.length === 1 ? 'shift' : 'shifts'} ridden, ${km.toFixed(1)} km in all.`
    : 'No shifts ridden yet.';
  $('max-hr').value = bank.data.profile.maxHr;
  $('spoken').checked = bank.data.profile.spokenCalls;
}

function say(text) {
  $('menu-message').textContent = text;
}

function warnIfUnsaved() {
  if (!bank.persistent) say('This browser is blocking storage, so progress will not be kept.');
}

function ask(question, yes, no) {
  const box = $('ask');
  const [yesButton, noButton] = box.querySelectorAll('button');
  box.querySelector('p').textContent = question;
  yesButton.textContent = yes;
  noButton.textContent = no;
  box.returnValue = '';
  box.showModal();
  return new Promise((done) => box.addEventListener('close', () => done(box.returnValue === 'yes'), { once: true }));
}

$('max-hr').addEventListener('change', (e) => {
  if (e.target.validity.valid && e.target.value) bank.data.profile.maxHr = Number(e.target.value);
  bank.write();
  showBank();
});

$('spoken').addEventListener('change', (e) => {
  bank.data.profile.spokenCalls = e.target.checked;
  bank.write();
});

$('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([bank.export()], { type: 'application/json' }));
  const day = new Date().toLocaleDateString('en-CA');
  Object.assign(document.createElement('a'), { href: url, download: `still-hot-backup-${day}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});

$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  if (!file) return;
  try {
    const save = parseSave(await file.text());
    const mine = bank.data.history.length;
    if (mine && !(await ask(`Replace the ${mine} saved rides here with the ${save.history.length} in this backup?`, 'Replace', 'Keep mine'))) return;
    bank.import(save);
    showBank();
    say('Backup restored.');
    warnIfUnsaved();
  } catch {
    say('That file is not a backup from this game.');
  } finally {
    e.target.value = '';
  }
});

let samples = []; // preview only

function openLog(result = '', earned = []) {
  const real = bank.data.history.some((h) => !h.desk);
  drawLog($('log'), real ? bank.data.history : [...samples, ...bank.data.history]);
  const [line, list] = $('log-result').children;
  $('log-result').hidden = !result;
  line.textContent = result;
  list.replaceChildren(...earned.map((a) => Object.assign(document.createElement('li'), { textContent: `Achievement earned: ${a.name}` })));
  $('log').showModal();
  $('log').scrollTop = 0;
}
$('open-log').addEventListener('click', () => openLog());

// --- Full screen ---------------------------------------------------------

// The home screen app is already full screen, and the preview is not allowed to be.
const canFullScreen = document.fullscreenEnabled && !matchMedia('(display-mode: fullscreen)').matches;
const goFullScreen = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' });
$('fullscreen').hidden = !canFullScreen;
$('fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else goFullScreen().catch(() => say('This browser would not go full screen.'));
});
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').textContent = document.fullscreenElement ? 'Leave full screen' : 'Go full screen';
});

// --- Sensors ------------------------------------------------------------

const STATUS_TEXT = {
  connecting: (name) => `Connecting to ${name}`,
  connected: (name) => `${name} connected`,
  lost: (name) => `${name} lost. Reconnecting`,
  'wrong-mode': () => 'This sensor is sending speed, not cadence. Switch its mode and re-pair.',
};

function bindPairing(key, button, pairSensor) {
  const label = button.querySelector('span');
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await pairSensor(telemetry, (status, name) => {
        sensors[key] = status;
        button.dataset.status = status;
        label.textContent = STATUS_TEXT[status](name);
        if (status === 'connected') setDesk(false);
        showSource();
      });
    } catch (err) {
      button.disabled = false;
      delete button.dataset.status;
      sensors[key] = 'none';
      if (err.name === 'NotFoundError') label.textContent = 'Nothing chosen. Tap to try again';
      else if (err.name === 'SecurityError') label.textContent = 'Bluetooth is blocked on this page';
      else label.textContent = navigator.bluetooth ? 'Could not connect. Tap to try again' : err.message;
    }
  });
}
bindPairing('cadence', $('pair-cadence'), pairCadence);
bindPairing('hr', $('pair-hr'), pairHeartRate);

// --- Desk test ----------------------------------------------------------

function setDesk(open) {
  $('desk').hidden = !open;
  $('desk-toggle').setAttribute('aria-expanded', open);
}

function setScale(scale) {
  telemetry.timeScale = scale;
  for (const b of $('scales').children) b.setAttribute('aria-pressed', Number(b.dataset.scale) === scale);
}

function setSim(rpm, bpm) {
  Object.assign(telemetry.sim, { rpm, bpm });
  $('sim-rpm').value = rpm;
  $('sim-bpm').value = bpm;
  $('out-rpm').textContent = `${rpm} RPM`;
  $('out-bpm').textContent = `${bpm} BPM`;
}

/** Real cadence retires the simulator completely: a real ride must run at real speed with nothing to tap. */
function showSource() {
  const real = Boolean(telemetry.cadence);
  $('desk-toggle').hidden = real;
  if (real) {
    setDesk(false);
    setScale(1);
  }
  $('start').textContent = real ? 'Start shift' : 'Start desk test shift';
}

$('desk-toggle').addEventListener('click', () => setDesk($('desk').hidden));
for (const id of ['sim-rpm', 'sim-bpm']) {
  $(id).addEventListener('input', () => setSim(Number($('sim-rpm').value), Number($('sim-bpm').value)));
}
$('sim-hr-on').addEventListener('change', (e) => { telemetry.sim.hrOn = e.target.checked; });
$('presets').addEventListener('click', ({ target: { dataset } }) => dataset.rpm && setSim(Number(dataset.rpm), Number(dataset.bpm)));
$('scales').addEventListener('click', ({ target: { dataset } }) => dataset.scale && setScale(Number(dataset.scale)));

// --- Shift --------------------------------------------------------------

let awake = true;

// Paired is not proven: the check waits for a real crank turn and a real pulse before the shift may start.
let pedalled = false;

function drawCheck(t) {
  const paired = Boolean(telemetry.cadence);
  if (sensors.cadence === 'lost') pedalled = false;
  else if (paired && t.rpm > 0) pedalled = true; // stays true so the rider can stop to tap Start
  const cadence = !paired ? [false, 'No sensor paired. Using the desk test sliders']
    : sensors.cadence === 'lost' ? [false, 'Signal lost. Reconnecting']
    : pedalled ? [true, `Working. ${Math.round(t.rpm)} RPM`]
    : sensors.cadence === 'wrong-mode' ? [false, 'Sending speed, not cadence. Switch the sensor mode']
    : [false, 'Connected. Pedal a few turns to test it'];
  const hr = !telemetry.hr ? [false, paired ? 'Not paired. Effort will come from cadence' : 'No monitor paired']
    : t.bpm ? [true, `Working. ${t.bpm} BPM`]
    : [false, sensors.hr === 'lost' ? 'Signal lost. Reconnecting' : 'Connected. Waiting for a pulse'];
  for (const [id, [ok, text]] of [['check-cadence', cadence], ['check-hr', hr]]) {
    $(id).dataset.ok = ok;
    $(id).lastChild.textContent = text;
  }
  $('go').disabled = paired && !pedalled;
  $('go').textContent = !paired ? 'Start desk test shift' : telemetry.hr && !t.bpm ? 'Start without pulse' : 'Start shift';
}

$('start').addEventListener('click', () => {
  pedalled = false;
  $('check').returnValue = '';
  $('check').showModal();
});

$('check').addEventListener('close', () => {
  if ($('check').returnValue !== 'go') return;
  const durationMinutes = Number(document.querySelector('[name=minutes]:checked').value);
  const { unlockedDistricts, activeUpgrades } = bank.data;
  const desk = !telemetry.cadence;
  const past = bank.data.history.filter((h) => h.desk === desk);
  ride = { plannedMinutes: durationMinutes, elapsed: 0, desk, stats: new RideStats(), checkpointIn: CHECKPOINT_S, trace: [0] };
  cartridge.startShift({
    durationMinutes, unlockedDistricts, activeUpgrades,
    ghost: bank.data.ghosts[ghostKey(durationMinutes, desk)] ?? (import.meta.env.VITE_PREVIEW ? sampleGhost(durationMinutes) : null),
    ridesSoFar: past.length,
    finishedShifts: finishedCount(past),
    usualRpm: usualRpm(past),
    spokenCalls: bank.data.profile.spokenCalls,
  });
  document.body.dataset.screen = 'ride';
  say('');
  if (canFullScreen && !document.fullscreenElement) goFullScreen().catch(() => {}); // nice to have
  keepAwake().then((ok) => { awake = ok; });
});

$('end').addEventListener('click', async () => {
  if (await ask('End this shift now?', 'End shift', 'Keep riding') && ride) finish(cartridge.endShift());
});

const rideRecord = () => ({
  minutes: Math.min(ride.elapsed / 60, ride.plannedMinutes),
  plannedMinutes: ride.plannedMinutes,
  desk: ride.desk,
  ...ride.stats.result(),
});

const realRides = () => bank.data.history.filter((h) => !h.desk);

function finish(summary) {
  const { desk } = ride;
  const record = rideRecord();
  const before = achievements(realRides());
  const { note: story, ...figures } = summary;
  const whole = record.minutes === ride.plannedMinutes;
  const logged = bank.recordShift(figures, record, whole ? [...ride.trace.slice(0, record.minutes * 60 / TRACE_STEP_S), figures.distanceKm] : null);
  const earned = achievements(realRides()).filter((a, i) => a.earned && !before[i].earned);
  ride = null;
  letSleep();
  if ($('ask').open) $('ask').close();
  document.body.dataset.screen = 'menu';
  showBank();
  const result = `${desk ? 'Desk test' : 'Shift'} over: ${Math.round(record.minutes)} min, ${summary.distanceKm.toFixed(1)} km.`;
  const notes = logged
    ? [desk ? '' : compareWithLast(realRides()), figures.contractDone ? 'Bonus earned.' : '', story]
    : ['Rides under a minute are not logged.'];
  openLog([result, ...notes].filter(Boolean).join(' '), earned);
  warnIfUnsaved();
}

const minSec = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function drawHud(t) {
  const left = Math.max(0, Math.ceil(ride.plannedMinutes * 60 - ride.elapsed));
  $('clock').textContent = minSec(left);
  $('hud-rpm').firstChild.textContent = Math.round(t.smoothedRpm);
  $('hud-hr').firstChild.textContent = t.bpm ?? t.hrZone;
  $('hud-hr').lastChild.textContent = t.bpm ? `BPM, zone ${t.hrZone}` : 'Effort zone';
  const { call, gapM, contract } = cartridge.status();
  $('hud-call').textContent = call ? `${call.who}: ${call.words}` : '';
  $('hud-ghost').textContent = gapM === null ? '' : Math.abs(gapM) < 10 ? 'Level with your ghost' : `${Math.round(Math.abs(gapM))} m ${gapM > 0 ? 'ahead of' : 'behind'} your ghost`;
  $('hud-contract').textContent = !contract ? '' : contract.seconds >= contract.needed ? 'Bonus earned'
    : `Bonus ${contract.target}: ${minSec(contract.seconds)} of ${minSec(contract.needed)}`;
  $('hud-message').textContent = sensors.cadence === 'lost' ? 'Cadence sensor lost. Reconnecting'
    : sensors.cadence === 'wrong-mode' ? 'Sensor is in speed mode'
    : !awake && ride.elapsed < 10 ? 'Screen may sleep on this device' : '';
}

function frame(now) {
  requestAnimationFrame(frame);
  timer.update(now);
  const realDt = timer.getDelta();
  const t = telemetry.sample(realDt, bank.data.profile.maxHr);
  if (ride) {
    ride.elapsed += t.dt;
    ride.stats.add(t);
    while (ride.elapsed >= ride.trace.length * TRACE_STEP_S) ride.trace.push(Number(cartridge.distanceKm().toFixed(4)));
    ride.checkpointIn -= realDt;
    if (ride.checkpointIn < 0) {
      ride.checkpointIn = CHECKPOINT_S;
      bank.checkpoint({ ...rideRecord(), distanceKm: cartridge.distanceKm() });
    }
  }
  const summary = cartridge.update(t, realDt);
  if (cartridge.fps()) $('desk-toggle').textContent = ride ? cartridge.fps().split(',')[0] : `Desk test (${cartridge.fps()})`; // short beside the clock on a phone
  if (summary) finish(summary);
  else if (ride) drawHud(t);
  else if ($('check').open) drawCheck(t);
}

if (import.meta.env.VITE_PREVIEW) {
  $('sensors').hidden = $('backup').hidden = true;
  $('preview-note').hidden = $('sample-note').hidden = false;
  samples = sampleRides();
}
setSim(75, 120);
setDesk(innerWidth > 1000);
showSource();
showBank();
warnIfUnsaved();
requestAnimationFrame(frame);
