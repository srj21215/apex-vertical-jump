/**
 * Vertical Jump Airtime Physics Engine
 * Uses standard projectile kinematics under constant Earth gravity:
 *   h = (1/8) * g * t^2
 *   v0 = (1/2) * g * t
 *   t_apex = t / 2
 */

export const GRAVITY_M_S2 = 9.80665;
export const CM_PER_INCH = 2.54;
export const M_S_TO_MPH = 2.2369362920544;

export function heightMetersFromAirTime(airTimeSec, g = GRAVITY_M_S2) {
  if (!Number.isFinite(airTimeSec) || airTimeSec <= 0) return 0;
  return 0.125 * g * airTimeSec * airTimeSec;
}

export function classifyVerticalJump(inches) {
  if (inches < 14) return { tier: "Foundational", pct: Math.max(4, (inches / 38) * 100) };
  if (inches < 20) return { tier: "Average", pct: (inches / 38) * 100 };
  if (inches < 26) return { tier: "Athletic", pct: (inches / 38) * 100 };
  if (inches < 32) return { tier: "Collegiate", pct: (inches / 38) * 100 };
  return { tier: "Elite", pct: Math.min(100, (inches / 38) * 100) };
}

/**
 * Computes full jump telemetry from video playback timestamps.
 * @param {object} params
 * @param {number} params.takeoffSec   - Takeoff timestamp in video playback seconds
 * @param {number} params.landingSec   - Landing timestamp in video playback seconds
 * @param {number} params.slowMoFactor - Capture speed divided by video playback speed (e.g. 4 for 120fps stored at 30fps)
 * @param {number} params.captureFps   - True recording frame rate in frames/second
 * @param {number} [params.gravity]    - Gravitational acceleration in m/s^2
 */
export function computeJumpMetrics({
  takeoffSec,
  landingSec,
  slowMoFactor = 1,
  captureFps = 60,
  gravity = GRAVITY_M_S2,
}) {
  const safeSlowMo = Math.max(0.25, Number(slowMoFactor) || 1);
  const safeFps = Math.max(15, Math.min(480, Number(captureFps) || 60));
  const frameDurationReal = 1 / safeFps;

  const valid =
    Number.isFinite(takeoffSec) &&
    Number.isFinite(landingSec) &&
    landingSec > takeoffSec;

  if (!valid) {
    return null;
  }

  const playbackDuration = landingSec - takeoffSec;
  const airTimeSec = playbackDuration / safeSlowMo;
  const heightM = heightMetersFromAirTime(airTimeSec, gravity);
  const heightCm = heightM * 100;
  const heightIn = heightCm / CM_PER_INCH;
  const takeoffVelocityMs = 0.5 * gravity * airTimeSec;
  const takeoffVelocityMph = takeoffVelocityMs * M_S_TO_MPH;
  const apexTimeSec = airTimeSec * 0.5;

  // ±1 frame error margin (real-time frame interval)
  const lowAir = Math.max(0, airTimeSec - frameDurationReal);
  const highAir = airTimeSec + frameDurationReal;
  const lowCm = heightMetersFromAirTime(lowAir, gravity) * 100;
  const highCm = heightMetersFromAirTime(highAir, gravity) * 100;
  const marginCm = (highCm - lowCm) / 2;
  const marginIn = marginCm / CM_PER_INCH;

  // Sensitivity table for ±2 and ±1 frame offsets
  const sensitivity = [-2, -1, 0, 1, 2].map((deltaFrames) => {
    const t = Math.max(0, airTimeSec + deltaFrames * frameDurationReal);
    const cm = heightMetersFromAirTime(t, gravity) * 100;
    return {
      offset: deltaFrames,
      label: deltaFrames === 0 ? "0 frames" : `${deltaFrames > 0 ? "+" : ""}${deltaFrames} frame${Math.abs(deltaFrames) === 1 ? "" : "s"}`,
      airTimeSec: t,
      heightCm: cm,
      heightIn: cm / CM_PER_INCH,
    };
  });

  // Quality diagnostics
  const warnings = [];
  if (heightIn > 48) {
    warnings.push(
      `Calculated height (${heightIn.toFixed(1)} in) exceeds typical human range. Check if this video is slow-motion and adjust Recording Speed.`
    );
  } else if (airTimeSec < 0.18) {
    warnings.push(
      "Very short airtime detected (<0.18 s). Confirm the takeoff and landing markers bracket the full airborne phase."
    );
  } else if (safeFps <= 30 && marginIn >= 1.1) {
    warnings.push(
      `At ${safeFps} fps, ±1 frame shifts height by ±${marginIn.toFixed(1)} in (±${marginCm.toFixed(1)} cm). Filming at 120–240 fps improves precision.`
    );
  }

  return {
    takeoffSec,
    landingSec,
    playbackDuration,
    slowMoFactor: safeSlowMo,
    captureFps: safeFps,
    gravity,
    airTimeSec,
    apexTimeSec,
    heightM,
    heightCm,
    heightIn,
    takeoffVelocityMs,
    takeoffVelocityMph,
    marginCm,
    marginIn,
    benchmark: classifyVerticalJump(heightIn),
    sensitivity,
    warnings,
  };
}

export function formatJumpValue(metrics, unit, decimals = 1) {
  if (!metrics) return "—";
  const val = unit === "cm" ? metrics.heightCm : metrics.heightIn;
  return val.toFixed(decimals);
}

export function formatTimestamp(sec, decimals = 3) {
  if (!Number.isFinite(sec)) return "—";
  return `${Math.max(0, sec).toFixed(decimals)} s`;
}
