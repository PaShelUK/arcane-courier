import { parseCsc, parseHeartRate, CrankCounter } from './parsers.js';

const RETRY_MS = [1000, 2000, 5000, 10000];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Pairs one BLE sensor and keeps it connected. Must first be called from a tap.
 * onStatus gets 'connecting' | 'connected' | 'lost'.
 */
async function pair(service, characteristic, onValue, onStatus) {
  if (!navigator.bluetooth) {
    throw new Error('Bluetooth is not available here. Use Chrome on Android over HTTPS or localhost.');
  }
  const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [service] }] });
  const name = device.name || 'Sensor';

  const connect = async () => {
    const server = await device.gatt.connect();
    const ch = await (await server.getPrimaryService(service)).getCharacteristic(characteristic);
    ch.addEventListener('characteristicvaluechanged', (e) => onValue(e.target.value));
    await ch.startNotifications();
    onStatus('connected', name);
  };

  onStatus('connecting', name);
  try {
    await connect();
  } catch (err) {
    device.gatt.disconnect();
    throw err;
  }

  let retrying = false;
  device.addEventListener('gattserverdisconnected', async () => {
    if (retrying) return;
    retrying = true;
    onStatus('lost', name);
    for (let i = 0; retrying; i++) {
      await wait(RETRY_MS[Math.min(i, RETRY_MS.length - 1)]);
      try {
        await connect();
        retrying = !device.gatt.connected;
      } catch {
        device.gatt.disconnect(); // clear a half-open link before the next try
      }
    }
  });
}

export function pairCadence(telemetry, onStatus) {
  const counter = new CrankCounter();
  let warned = false;
  return pair('cycling_speed_and_cadence', 'csc_measurement', (view) => {
    const crank = parseCsc(view);
    if (crank) counter.push(crank, performance.now());
    else if (!warned) {
      warned = true;
      onStatus('wrong-mode');
    }
  }, (status, name) => {
    if (status === 'connected') telemetry.cadence = counter;
    onStatus(status, name);
  });
}

export function pairHeartRate(telemetry, onStatus) {
  return pair('heart_rate', 'heart_rate_measurement', (view) => {
    telemetry.hr = { bpm: parseHeartRate(view), at: performance.now() };
  }, (status, name) => {
    if (status === 'connected') telemetry.hr ??= { bpm: null, at: -Infinity };
    onStatus(status, name);
  });
}
