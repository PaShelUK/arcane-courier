import { Scene } from './scene.js';
import { CourierAudio } from './audio.js';
import { pickContract, WARM_UP_S } from './contracts.js';
import { chapter } from './story.js';

const METRES_PER_REV = 5.5; // a middling road gear: 75 RPM is about 25 km/h
const CALL_S = 6;
const PASS_CALL_EVERY_S = 120;

/** Ghost traces hold the distance in km at every TRACE_STEP_S of a past ride. */
export const TRACE_STEP_S = 10;

export function traceAt(trace, seconds) {
  const at = Math.min(seconds / TRACE_STEP_S, trace.length - 1);
  const i = Math.floor(at);
  return trace[i] + ((trace[i + 1] ?? trace[i]) - trace[i]) * (at - i);
}

/**
 * Cartridge contract. The shell calls:
 *   mount(canvas)            once; before a shift starts, update() just idles behind the menu
 *   startShift(shiftConfig)  from a tap, so audio may begin. Beyond the spec's fields, shiftConfig has
 *                            ghost (a distance trace or null), ridesSoFar, usualRpm and spokenCalls
 *   update(telemetry, realDt) every frame; returns a shiftSummary on the frame the shift completes
 *   status()                 what the HUD should show right now
 *   distanceKm()             distance so far, for the shell's safety copy of the ride
 *   endShift()               when the rider stops early; returns the shiftSummary so far
 * Deliveries, brass marks and trophies stay at zero until their rules are specified.
 */
export function mount(canvas) {
  const scene = new Scene(canvas);
  let shift = null;

  scene.onThunder = () => shift?.audio.thunder();

  function call(words) {
    shift.queue.push(words);
  }

  function radio(realDt) {
    shift.callLeft -= realDt;
    if (shift.callLeft > 0) return;
    shift.callNow = shift.queue.shift() ?? '';
    if (!shift.callNow) return;
    shift.callLeft = CALL_S;
    if (shift.spokenCalls) shift.audio.speak(shift.callNow);
  }

  function raceGhost() {
    if (!shift.ghost) return;
    const ghostKm = traceAt(shift.ghost, shift.elapsed);
    const recentKm = ghostKm - traceAt(shift.ghost, Math.max(0, shift.elapsed - TRACE_STEP_S));
    shift.gapM = (shift.distanceKm - ghostKm) * 1000;
    shift.ghostRpm = (recentKm * 1000 / METRES_PER_REV) * (60 / TRACE_STEP_S);
    const ahead = shift.gapM > 10 ? true : shift.gapM < -10 ? false : shift.ahead; // 10 m either way stops flicker
    if (ahead !== shift.ahead && shift.elapsed > 60 && shift.elapsed - shift.passedAt > PASS_CALL_EVERY_S) {
      call(ahead ? 'You have passed your ghost.' : 'Your ghost just passed you.');
      shift.passedAt = shift.elapsed;
    }
    shift.ahead = ahead;
  }

  function workContract({ smoothedRpm }, dt) {
    const { contract } = shift;
    if (shift.elapsed < WARM_UP_S || shift.contractS >= contract.minutes * 60) return;
    if (!shift.contractOpen) {
      shift.contractOpen = true;
      call(contract.call);
    }
    // Judge the figure the rider sees, or 79.6 reads as 80 on screen but does not count.
    const shown = Math.round(smoothedRpm);
    if (shown < contract.lo || shown > contract.hi) return;
    shift.contractS += dt;
    if (shift.contractS >= contract.minutes * 60) call('Contract complete. Fine work.');
  }

  function endShift() {
    const { distanceKm, contract, contractS, story } = shift;
    const finished = shift.elapsed >= shift.lengthS;
    shift.audio.close();
    scene.setGhost(null);
    scene.setRiding(false);
    shift = null;
    return {
      completedDrops: 0, onTimeDrops: 0, brassMarksEarned: 0, distanceKm, trophiesUnlocked: [],
      contractDone: contractS >= contract.minutes * 60,
      note: finished ? `Chapter ${story.number} finished. Next: ${story.next}.` : `Chapter ${story.number}, ${story.title}, will replay next time.`,
    };
  }

  return {
    startShift({ durationMinutes, ghost, ridesSoFar, usualRpm, finishedShifts, spokenCalls }) {
      const story = chapter(finishedShifts);
      scene.setRiding(true);
      shift = {
        lengthS: durationMinutes * 60, elapsed: 0, distanceKm: 0, audio: new CourierAudio(), spokenCalls,
        ghost, gapM: 0, ghostRpm: 0, ahead: true, passedAt: 0,
        contract: pickContract(ridesSoFar, usualRpm), contractS: 0, contractOpen: false,
        story, calls: [...story.calls], queue: [`Chapter ${story.number}. ${story.title}.`], callNow: '', callLeft: 0,
      };
    },
    update(telemetry, realDt) {
      if (shift) {
        const dt = Math.min(telemetry.dt, shift.lengthS - shift.elapsed);
        shift.elapsed += dt;
        shift.distanceKm += (telemetry.smoothedRpm / 60) * dt * METRES_PER_REV / 1000;
        shift.audio.setRpm(telemetry.smoothedRpm);
        while (shift.calls.length && shift.elapsed >= shift.calls[0].at * shift.lengthS) call(shift.calls.shift().words);
        raceGhost();
        workContract(telemetry, dt);
        radio(realDt);
        scene.setGhost(shift.ghost && { gapM: shift.gapM, rpm: shift.ghostRpm });
      }
      scene.render(telemetry, realDt);
      return shift && shift.elapsed >= shift.lengthS ? endShift() : null;
    },
    fps: () => scene.fps,
    status() {
      const { contract, contractS, contractOpen, ghost, gapM } = shift;
      return {
        call: shift.callNow,
        gapM: ghost ? gapM : null,
        contract: contractOpen ? { target: contract.target, seconds: Math.min(contractS, contract.minutes * 60), needed: contract.minutes * 60 } : null,
      };
    },
    distanceKm: () => shift.distanceKm,
    endShift,
  };
}
