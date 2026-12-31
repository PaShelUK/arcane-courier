import { Scene } from './scene.js';
import { CourierAudio } from './audio.js';

const METRES_PER_REV = 5.5; // a middling road gear: 75 RPM is about 25 km/h

/**
 * Cartridge contract. The shell calls:
 *   mount(canvas)            once; before a shift starts, update() just idles behind the menu
 *   startShift(shiftConfig)  from a tap, so audio may begin
 *   update(telemetry, realDt) every frame; returns a shiftSummary on the frame the shift completes
 *   distanceKm()             distance so far, for the shell's safety copy of the ride
 *   endShift()               when the rider stops early; returns the shiftSummary so far
 * Deliveries, brass marks and trophies stay at zero until their rules are specified.
 */
export function mount(canvas) {
  const scene = new Scene(canvas);
  let shift = null;

  function endShift() {
    const { distanceKm } = shift;
    shift.audio.close();
    shift = null;
    return { completedDrops: 0, onTimeDrops: 0, brassMarksEarned: 0, distanceKm, trophiesUnlocked: [] };
  }

  scene.onThunder = () => shift?.audio.thunder();

  return {
    startShift(shiftConfig) {
      shift = { left: shiftConfig.durationMinutes * 60, distanceKm: 0, audio: new CourierAudio() };
    },
    update(telemetry, realDt) {
      scene.render(telemetry, realDt);
      if (!shift) return null;
      const dt = Math.min(telemetry.dt, shift.left);
      shift.distanceKm += (telemetry.smoothedRpm / 60) * dt * METRES_PER_REV / 1000;
      shift.left -= telemetry.dt;
      shift.audio.setRpm(telemetry.smoothedRpm);
      return shift.left <= 0 ? endShift() : null;
    },
    distanceKm: () => shift.distanceKm,
    endShift,
  };
}
