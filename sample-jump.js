/**
 * Synthetic Sample Jump Generator (Biomechanical Demo)
 * Renders an articulated studio silhouette performing a realistic countermovement jump
 * driven by true projectile physics (air time = 0.680 s -> 56.7 cm / 22.3 in).
 * Clearly labeled in the UI as "Sample Demo (Synthetic)".
 */

import { GRAVITY_M_S2 } from "./physics.js";
import { LM, detectJumpsFromSamples } from "./pose-engine.js";

export const SAMPLE_CONFIG = {
  duration: 2.2,
  fps: 60,
  takeoffSec: 0.78,
  landingSec: 1.46, // 0.680 s airtime -> 56.7 cm / 22.3 in
  groundY: 0.84,
};

function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/**
 * Generates normalized 33-point MediaPipe-compatible landmarks at time t.
 */
function buildPoseAtTime(t) {
  const { takeoffSec, landingSec, groundY } = SAMPLE_CONFIG;
  const airDuration = landingSec - takeoffSec;
  const bodyX = 0.48;

  // Compute foot elevation & knee/hip crouch angle across jump phases
  let footLiftM = 0;
  let crouch = 0; // 0 = upright standing, 1 = deep countermovement
  let armSwing = 0; // -1 = swung back, +1 = reached overhead
  let ankleExt = 0; // 0 = flat foot, 1 = plantarflexed toes

  if (t < takeoffSec) {
    // Standing -> countermovement dip -> explosive triple extension
    if (t < 0.22) {
      crouch = 0;
      armSwing = 0;
    } else if (t < 0.54) {
      const p = easeInOut((t - 0.22) / 0.32);
      crouch = p * 0.92;
      armSwing = -p * 0.85;
    } else {
      const p = clamp((t - 0.54) / (takeoffSec - 0.54));
      crouch = (1 - easeInOut(p)) * 0.92;
      armSwing = -0.85 + easeInOut(p) * 1.85;
      ankleExt = clamp((p - 0.55) / 0.45);
    }
  } else if (t <= landingSec) {
    // True parabolic projectile motion
    const tf = t - takeoffSec;
    const v0 = 0.5 * GRAVITY_M_S2 * airDuration;
    footLiftM = Math.max(0, v0 * tf - 0.5 * GRAVITY_M_S2 * tf * tf);
    const flightFrac = tf / airDuration;
    crouch = 0.02 * Math.sin(flightFrac * Math.PI); // Straight legs for valid airtime physics
    armSwing = 1.0 - 0.65 * Math.pow(flightFrac, 1.4);
    ankleExt = 0.9 - 0.2 * flightFrac;
  } else {
    // Landing absorption -> return to upright stance
    const post = t - landingSec;
    if (post < 0.26) {
      const p = easeInOut(post / 0.26);
      crouch = p * 0.78;
      armSwing = 0.35 - p * 0.4;
      ankleExt = (1 - p) * 0.4;
    } else {
      const p = easeInOut(clamp((post - 0.26) / 0.42));
      crouch = 0.78 * (1 - p);
      armSwing = -0.05 * (1 - p);
    }
  }

  // Scale: person standing height ~0.58 of canvas height (~1.78 m)
  const pxPerMeter = 0.58 / 1.78;
  const footBaseY = groundY - footLiftM * pxPerMeter;

  const hipDrop = crouch * 0.115;
  const torsoLean = crouch * 0.055;
  const kneeForward = crouch * 0.048;

  const ankleY = footBaseY - 0.028 - ankleExt * 0.018;
  const toeY = footBaseY;
  const heelY = footBaseY - ankleExt * 0.032;

  const hipY = ankleY - 0.265 + hipDrop;
  const hipX = bodyX - torsoLean * 0.6;

  const kneeY = (hipY + ankleY) * 0.5 + crouch * 0.025;
  const kneeX = bodyX + kneeForward;

  const shoulderY = hipY - 0.195 + crouch * 0.028;
  const shoulderX = hipX + torsoLean;

  const headY = shoulderY - 0.072;
  const headX = shoulderX + torsoLean * 0.22;

  // Arms swing back then drive overhead
  const armAngle = -0.35 + armSwing * 2.15; // radians from downward
  const elbowX = shoulderX + Math.sin(armAngle) * 0.095;
  const elbowY = shoulderY + Math.cos(armAngle) * 0.105;
  const wristX = elbowX + Math.sin(armAngle + 0.18) * 0.09;
  const wristY = elbowY + Math.cos(armAngle + 0.18) * 0.1;

  // Populate sparse 33-point MediaPipe structure
  const lms = Array.from({ length: 33 }, () => ({ x: bodyX, y: hipY, z: 0, visibility: 0 }));
  const set = (idx, x, y, visibility = 0.98) => {
    lms[idx] = { x, y, z: 0, visibility };
  };

  set(LM.NOSE, headX + 0.018, headY, 0.98);
  set(LM.LEFT_SHOULDER, shoulderX - 0.008, shoulderY);
  set(LM.RIGHT_SHOULDER, shoulderX + 0.008, shoulderY);
  set(LM.LEFT_ELBOW, elbowX - 0.008, elbowY);
  set(LM.RIGHT_ELBOW, elbowX + 0.008, elbowY);
  set(LM.LEFT_WRIST, wristX - 0.008, wristY);
  set(LM.RIGHT_WRIST, wristX + 0.008, wristY);

  set(LM.LEFT_HIP, hipX - 0.007, hipY);
  set(LM.RIGHT_HIP, hipX + 0.007, hipY);
  set(LM.LEFT_KNEE, kneeX - 0.009, kneeY);
  set(LM.RIGHT_KNEE, kneeX + 0.009, kneeY);
  set(LM.LEFT_ANKLE, bodyX - 0.008, ankleY);
  set(LM.RIGHT_ANKLE, bodyX + 0.008, ankleY);

  set(LM.LEFT_HEEL, bodyX - 0.025, heelY);
  set(LM.RIGHT_HEEL, bodyX - 0.019, heelY);
  set(LM.LEFT_FOOT_INDEX, bodyX + 0.028, toeY);
  set(LM.RIGHT_FOOT_INDEX, bodyX + 0.036, toeY);

  return {
    landmarks: lms,
    footY: Math.max(heelY, toeY),
    bodySpan: Math.max(0.25, Math.max(heelY, toeY) - shoulderY),
    footLiftM,
  };
}

/**
 * Generates the full sample trajectory matching the AI analyzer output format.
 */
export function buildSampleAnalysis() {
  const { duration, fps } = SAMPLE_CONFIG;
  const total = Math.floor(duration * fps) + 1;
  const samples = [];

  for (let i = 0; i < total; i++) {
    const t = i / fps;
    const pose = buildPoseAtTime(t);
    samples.push({
      t,
      landmarks: pose.landmarks,
      rawFootY: pose.footY,
      hipY: pose.landmarks[LM.LEFT_HIP].y,
      bodySpan: pose.bodySpan,
      confidence: 0.99,
    });
  }

  const segmented = detectJumpsFromSamples(samples);
  return {
    ...segmented,
    // Keep exact physics ground truth for the synthetic demo
    groundY: SAMPLE_CONFIG.groundY,
    jumps: [
      {
        id: 1,
        takeoffSec: SAMPLE_CONFIG.takeoffSec,
        landingSec: SAMPLE_CONFIG.landingSec,
        apexSec: (SAMPLE_CONFIG.takeoffSec + SAMPLE_CONFIG.landingSec) / 2,
        peakNormElevation: segmented.jumps[0]?.peakNormElevation ?? 0.35,
        confidence: 0.99,
      },
    ],
    duration,
    sampleFps: fps,
    delegate: "Synthetic",
  };
}

/**
 * Draws the minimalist studio scene + articulated athlete figure onto a Canvas2D.
 */
export function drawSampleFrame(ctx, w, h, t) {
  const pose = buildPoseAtTime(t);
  const lms = pose.landmarks;
  const gy = SAMPLE_CONFIG.groundY * h;

  // Clean studio background
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#f2f1ec");
  bg.addColorStop(0.84, "#e9e7e0");
  bg.addColorStop(1, "#e1dfd7");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle floor plane line
  ctx.strokeStyle = "#cbc7bc";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, gy);
  ctx.lineTo(w, gy);
  ctx.stroke();

  // Soft distance tick grid on studio wall (subtle vertical ruler)
  ctx.save();
  ctx.strokeStyle = "rgba(20, 21, 23, 0.08)";
  ctx.fillStyle = "rgba(20, 21, 23, 0.38)";
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.textAlign = "right";
  const pxPerMeter = (0.58 * h) / 1.78;
  for (let cm = 10; cm <= 70; cm += 10) {
    const ry = gy - (cm / 100) * pxPerMeter;
    ctx.beginPath();
    ctx.moveTo(w * 0.16, ry);
    ctx.lineTo(w * 0.185, ry);
    ctx.stroke();
    ctx.fillText(`${cm}cm`, w * 0.152, ry + 3);
  }
  ctx.restore();

  // Soft shadow directly below feet that fades/shrinks with elevation
  const liftFrac = clamp(pose.footLiftM / 0.65);
  const shadowRx = w * (0.068 - liftFrac * 0.025);
  const shadowAlpha = 0.22 - liftFrac * 0.14;
  ctx.save();
  ctx.fillStyle = `rgba(20, 21, 23, ${shadowAlpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(lms[LM.RIGHT_FOOT_INDEX].x * w - w * 0.015, gy + 2, shadowRx, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Helper to stroke rounded anatomical limbs
  const pt = (idx) => ({ x: lms[idx].x * w, y: lms[idx].y * h });
  const drawLimb = (a, b, thickness, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };

  const s = pt(LM.RIGHT_SHOULDER);
  const el = pt(LM.RIGHT_ELBOW);
  const wr = pt(LM.RIGHT_WRIST);
  const hp = pt(LM.RIGHT_HIP);
  const kn = pt(LM.RIGHT_KNEE);
  const an = pt(LM.RIGHT_ANKLE);
  const hl = pt(LM.RIGHT_HEEL);
  const toe = pt(LM.RIGHT_FOOT_INDEX);
  const nose = pt(LM.NOSE);

  const unit = Math.min(w, h) / 600;

  // Back leg & arm slightly lighter for depth
  drawLimb(
    { x: hp.x - 5 * unit, y: hp.y },
    { x: kn.x - 6 * unit, y: kn.y },
    26 * unit,
    "#33363d"
  );
  drawLimb(
    { x: kn.x - 6 * unit, y: kn.y },
    { x: an.x - 5 * unit, y: an.y },
    18 * unit,
    "#c2a28c"
  );
  drawLimb(
    { x: s.x - 4 * unit, y: s.y },
    { x: el.x - 5 * unit, y: el.y },
    15 * unit,
    "#b89882"
  );

  // Torso (matte light-grey athletic tee)
  ctx.save();
  ctx.strokeStyle = "#8a8f98";
  ctx.lineWidth = 36 * unit;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(s.x, s.y + 4 * unit);
  ctx.lineTo(hp.x, hp.y - 6 * unit);
  ctx.stroke();
  ctx.restore();

  // Front shorts/thigh
  drawLimb(hp, kn, 28 * unit, "#202226");
  // Front calf
  drawLimb(kn, an, 19 * unit, "#cca992");
  // Shoe
  ctx.save();
  ctx.strokeStyle = "#16171a";
  ctx.lineWidth = 14 * unit;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(hl.x, hl.y - 3 * unit);
  ctx.lineTo(toe.x, toe.y - 3 * unit);
  ctx.stroke();
  ctx.restore();

  // Head
  ctx.save();
  ctx.fillStyle = "#cca992";
  ctx.beginPath();
  ctx.arc(nose.x - 10 * unit, nose.y, 19 * unit, 0, Math.PI * 2);
  ctx.fill();
  // Hair cap
  ctx.fillStyle = "#2d2a26";
  ctx.beginPath();
  ctx.arc(nose.x - 12 * unit, nose.y - 4 * unit, 18.5 * unit, Math.PI * 0.92, Math.PI * 1.98);
  ctx.fill();
  ctx.restore();

  // Front arm
  drawLimb(s, el, 16 * unit, "#cca992");
  drawLimb(el, wr, 13 * unit, "#cca992");
  // Short sleeve
  drawLimb(
    s,
    { x: s.x + (el.x - s.x) * 0.42, y: s.y + (el.y - s.y) * 0.42 },
    22 * unit,
    "#969ba4"
  );

  return pose;
}
