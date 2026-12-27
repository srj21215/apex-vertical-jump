/**
 * On-Device AI Pose Detection & Jump Event Segmentation Engine
 * Powered by Google AI Edge MediaPipe Tasks Vision (PoseLandmarker).
 * Runs 100% locally in the browser via WebAssembly / WebGL.
 */

const MEDIAPIPE_BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs";
const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm";
const MODEL_URLS = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
};

// MediaPipe Pose 33-landmark indices
export const LM = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
};

export const POSE_CONNECTIONS = [
  [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  [LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  [LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
  [LM.LEFT_SHOULDER, LM.LEFT_HIP],
  [LM.RIGHT_SHOULDER, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.LEFT_KNEE],
  [LM.LEFT_KNEE, LM.LEFT_ANKLE],
  [LM.LEFT_ANKLE, LM.LEFT_HEEL],
  [LM.LEFT_HEEL, LM.LEFT_FOOT_INDEX],
  [LM.LEFT_ANKLE, LM.LEFT_FOOT_INDEX],
  [LM.RIGHT_HIP, LM.RIGHT_KNEE],
  [LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
  [LM.RIGHT_ANKLE, LM.RIGHT_HEEL],
  [LM.RIGHT_HEEL, LM.RIGHT_FOOT_INDEX],
  [LM.RIGHT_ANKLE, LM.RIGHT_FOOT_INDEX],
];

const FOOT_INDICES = [
  LM.LEFT_HEEL,
  LM.RIGHT_HEEL,
  LM.LEFT_FOOT_INDEX,
  LM.RIGHT_FOOT_INDEX,
];

let cachedLandmarker = null;
let cachedVariant = null;
let cachedMode = null;
let cachedDelegate = null;

/**
 * Dynamically loads MediaPipe Vision and initializes PoseLandmarker.
 * Automatically falls back from GPU (WebGL) to CPU if needed.
 * @param {"lite"|"full"} variant
 * @param {(msg: string) => void} [onStatus]
 * @param {"IMAGE"|"VIDEO"} [runningMode]
 */
export async function ensurePoseLandmarker(variant = "lite", onStatus, runningMode = "IMAGE") {
  const mode = runningMode === "VIDEO" ? "VIDEO" : "IMAGE";
  if (cachedLandmarker && cachedVariant === variant && cachedMode === mode) {
    return { landmarker: cachedLandmarker, delegate: cachedDelegate };
  }

  onStatus?.("Loading MediaPipe Pose runtime…");
  const vision = await import(/* @vite-ignore */ MEDIAPIPE_BUNDLE_URL);
  const { FilesetResolver, PoseLandmarker } = vision;

  if (cachedLandmarker) {
    try {
      cachedLandmarker.close();
    } catch {
      // Ignore cleanup errors
    }
    cachedLandmarker = null;
    cachedVariant = null;
    cachedMode = null;
  }

  const filesetResolver = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
  const modelPath = MODEL_URLS[variant] || MODEL_URLS.lite;

  const tryCreate = async (delegate) => {
    return PoseLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: modelPath,
        delegate,
      },
      runningMode: mode,
      numPoses: 1,
      minPoseDetectionConfidence: 0.45,
      minPosePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
  };

  onStatus?.(`Downloading ${variant === "full" ? "Full" : "Lite"} pose model…`);
  let delegate = "GPU";
  try {
    cachedLandmarker = await tryCreate("GPU");
  } catch (gpuErr) {
    console.warn("MediaPipe GPU delegate unavailable, falling back to CPU:", gpuErr);
    delegate = "CPU";
    cachedLandmarker = await tryCreate("CPU");
  }

  cachedVariant = variant;
  cachedMode = mode;
  cachedDelegate = delegate;
  return { landmarker: cachedLandmarker, delegate };
}

/**
 * Seeks an HTMLVideoElement reliably with a safety timeout.
 */
function seekVideo(video, targetTime, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(video.duration || 0, targetTime));
    if (Math.abs(video.currentTime - clamped) < 0.0008 && video.readyState >= 2) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener("seeked", finish);
      resolve();
    };

    const timer = setTimeout(finish, timeoutMs);
    video.addEventListener("seeked", finish, { once: true });
    video.currentTime = clamped;
  });
}

/**
 * Extracts normalized foot-lowest Y (heels + toes) and body height span.
 */
export function extractFootMetrics(landmarks) {
  if (!landmarks || landmarks.length < 33) return null;

  const validFeet = FOOT_INDICES.map((idx) => landmarks[idx]).filter(
    (pt) => pt && (pt.visibility === undefined || pt.visibility > 0.28)
  );

  // Fall back to ankles if heels/toes are temporarily occluded
  const fallbackFeet = [landmarks[LM.LEFT_ANKLE], landmarks[LM.RIGHT_ANKLE]].filter(
    (pt) => pt && (pt.visibility === undefined || pt.visibility > 0.28)
  );

  const candidates = validFeet.length >= 2 ? validFeet : fallbackFeet;
  if (candidates.length === 0) return null;

  // Image space: y increases downward, so largest y = lowest point closest to ground
  let lowestY = -Infinity;
  let lowestIdx = null;
  for (const idx of FOOT_INDICES) {
    const pt = landmarks[idx];
    if (!pt || (pt.visibility !== undefined && pt.visibility <= 0.28)) continue;
    if (pt.y > lowestY) {
      lowestY = pt.y;
      lowestIdx = idx;
    }
  }
  if (!Number.isFinite(lowestY)) {
    lowestY = Math.max(...candidates.map((p) => p.y));
  }

  const lHip = landmarks[LM.LEFT_HIP];
  const rHip = landmarks[LM.RIGHT_HIP];
  const lShoulder = landmarks[LM.LEFT_SHOULDER];
  const rShoulder = landmarks[LM.RIGHT_SHOULDER];
  const hipY = lHip && rHip ? (lHip.y + rHip.y) / 2 : null;
  const shoulderY = lShoulder && rShoulder ? (lShoulder.y + rShoulder.y) / 2 : null;
  const torsoAndLegsHeight = shoulderY !== null ? Math.max(0.18, lowestY - shoulderY) : 0.55;

  const footConfidence =
    candidates.reduce((sum, p) => sum + (p.visibility ?? 0.8), 0) / candidates.length;

  return {
    lowestY,
    lowestIdx,
    hipY,
    shoulderY,
    bodySpan: torsoAndLegsHeight,
    confidence: footConfidence,
  };
}

function median3(arr) {
  if (arr.length < 3) return arr.slice();
  const out = arr.slice();
  for (let i = 1; i < arr.length - 1; i++) {
    const a = arr[i - 1];
    const b = arr[i];
    const c = arr[i + 1];
    if (a === null || b === null || c === null) continue;
    out[i] = a + b + c - Math.max(a, b, c) - Math.min(a, b, c);
  }
  return out;
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Segments one or more jump events from foot-elevation samples.
 * Returns sub-frame interpolated takeoff/landing timestamps.
 */
export function detectJumpsFromSamples(samples) {
  const valid = samples.filter((s) => s.rawFootY !== null && Number.isFinite(s.rawFootY));
  if (valid.length < 8) {
    return { groundY: 0.85, bodySpan: 0.55, threshold: 0.02, jumps: [], smoothedSamples: samples };
  }

  // Median-filter foot Y to suppress single-frame jitter without blurring sharp takeoff edges
  const rawArr = samples.map((s) => (s.rawFootY !== null ? s.rawFootY : null));
  const despiked = median3(rawArr);

  // Fill tiny gaps via linear interpolation for clean elevation plotting
  const validYs = despiked.filter((v) => v !== null);
  const medianBodySpan = percentile(
    valid.map((s) => s.bodySpan || 0.5),
    0.5
  );

  // Ground baseline: standing feet sit near the LOWEST (largest Y) percentile.
  // Use 85th percentile to stay resilient to both brief airborne frames and minor crouching.
  const groundY = percentile(validYs, 0.85);

  // Compute standing noise floor from samples near groundY
  const nearGround = validYs
    .map((y) => Math.abs(groundY - y))
    .filter((d) => d < medianBodySpan * 0.06);
  const noiseFloor = nearGround.length > 4 ? percentile(nearGround, 0.85) : medianBodySpan * 0.012;

  // Elevation above ground (positive upward)
  const enriched = samples.map((s, idx) => {
    const fy = despiked[idx];
    const elevation = fy !== null ? groundY - fy : null;
    const normElevation = elevation !== null ? elevation / Math.max(0.15, medianBodySpan) : null;
    return {
      ...s,
      footY: fy,
      elevation,
      normElevation,
    };
  });

  // Scale-invariant airborne threshold: max(4.2% of shoulder-to-foot height, 2.6× noise)
  const thresholdNorm = Math.max(0.042, Math.min(0.11, (noiseFloor * 2.6) / Math.max(0.15, medianBodySpan)));
  const threshold = thresholdNorm * medianBodySpan;

  // Find candidate airborne regions above threshold
  const jumps = [];
  let inAir = false;
  let startIdx = -1;
  let peakIdx = -1;
  let peakNorm = -Infinity;

  const finalizeRegion = (endIdx) => {
    if (startIdx < 0 || endIdx <= startIdx) return;
    const durationFrames = endIdx - startIdx;
    // Reject fleeting 1-2 frame glitches
    if (durationFrames < 2 || peakNorm < Math.max(thresholdNorm * 1.45, 0.065)) return;

    // Sub-frame linear interpolation at takeoff crossing
    let takeoffSec = enriched[startIdx].t;
    if (startIdx > 0) {
      const prev = enriched[startIdx - 1];
      const curr = enriched[startIdx];
      if (prev.normElevation !== null && curr.normElevation !== null && curr.normElevation > prev.normElevation) {
        const frac = (thresholdNorm - prev.normElevation) / (curr.normElevation - prev.normElevation);
        const clampedFrac = Math.max(0, Math.min(1, frac));
        takeoffSec = prev.t + clampedFrac * (curr.t - prev.t);
      }
    }

    // Sub-frame linear interpolation at landing crossing
    let landingSec = enriched[endIdx].t;
    if (endIdx < enriched.length - 1) {
      const curr = enriched[endIdx];
      const next = enriched[endIdx + 1];
      if (curr.normElevation !== null && next.normElevation !== null && curr.normElevation > next.normElevation) {
        const frac = (curr.normElevation - thresholdNorm) / (curr.normElevation - next.normElevation);
        const clampedFrac = Math.max(0, Math.min(1, frac));
        landingSec = curr.t + clampedFrac * (next.t - curr.t);
      }
    }

    const avgConf =
      enriched
        .slice(startIdx, endIdx + 1)
        .reduce((acc, s) => acc + (s.confidence || 0.7), 0) /
      Math.max(1, endIdx - startIdx + 1);

    jumps.push({
      id: jumps.length + 1,
      takeoffSec,
      landingSec,
      apexSec: enriched[peakIdx]?.t ?? (takeoffSec + landingSec) / 2,
      peakNormElevation: peakNorm,
      confidence: Math.min(1, Math.max(0, avgConf)),
    });
  };

  for (let i = 0; i < enriched.length; i++) {
    const val = enriched[i].normElevation;
    if (val === null) continue;

    if (!inAir && val >= thresholdNorm) {
      inAir = true;
      startIdx = i;
      peakIdx = i;
      peakNorm = val;
    } else if (inAir) {
      if (val > peakNorm) {
        peakNorm = val;
        peakIdx = i;
      }
      if (val < thresholdNorm * 0.92) {
        finalizeRegion(i - 1);
        inAir = false;
        startIdx = -1;
        peakIdx = -1;
        peakNorm = -Infinity;
      }
    }
  }
  if (inAir) {
    finalizeRegion(enriched.length - 1);
  }

  // Sort jumps chronologically, keep primary reference
  return {
    groundY,
    bodySpan: medianBodySpan,
    threshold,
    thresholdNorm,
    jumps,
    smoothedSamples: enriched,
  };
}

/**
 * Full deterministic AI pass across the uploaded video.
 */
export async function analyzeVideoWithAI({
  video,
  modelVariant = "lite",
  targetSampleFps = 60,
  onStatus,
  onProgress,
  abortSignal,
}) {
  const { landmarker, delegate } = await ensurePoseLandmarker(modelVariant, onStatus);
  const duration = video.duration;
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("Could not read video duration. Try a different MP4/MOV/WebM file.");
  }

  // Adaptive sampling rate: keep total frames <= 420 for snappy local UX
  const maxFrames = 420;
  const effectiveFps = Math.min(targetSampleFps, Math.max(20, maxFrames / duration));
  const step = 1 / effectiveFps;
  const totalFrames = Math.max(1, Math.floor(duration / step) + 1);

  const samples = [];
  onStatus?.(`Tracking feet across ${totalFrames} frames (${delegate})…`);

  const originalTime = video.currentTime;
  for (let i = 0; i < totalFrames; i++) {
    if (abortSignal?.aborted) {
      throw new DOMException("Analysis canceled", "AbortError");
    }

    const t = Math.min(duration - 0.001, i * step);
    await seekVideo(video, t);

    let landmarks = null;
    let metrics = null;
    try {
      const result = landmarker.detect(video);
      if (result?.landmarks?.length > 0) {
        landmarks = result.landmarks[0].map((pt) => ({
          x: pt.x,
          y: pt.y,
          z: pt.z,
          visibility: pt.visibility ?? 1,
        }));
        metrics = extractFootMetrics(landmarks);
      }
    } catch (frameErr) {
      console.warn("Pose frame skipped at t=", t, frameErr);
    }

    samples.push({
      t,
      landmarks,
      rawFootY: metrics?.lowestY ?? null,
      lowestIdx: metrics?.lowestIdx ?? null,
      hipY: metrics?.hipY ?? null,
      bodySpan: metrics?.bodySpan ?? null,
      confidence: metrics?.confidence ?? 0,
    });

    const pct = Math.round(((i + 1) / totalFrames) * 100);
    onProgress?.(pct, i + 1, totalFrames);

    // Yield briefly so the progress bar stays silky smooth
    if (i % 4 === 0) {
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  await seekVideo(video, originalTime);
  const segmented = detectJumpsFromSamples(samples);
  return {
    ...segmented,
    delegate,
    sampleFps: effectiveFps,
    duration,
  };
}

/**
 * Computes the rendered content box for object-fit: contain.
 */
export function getContainedRect(mediaW, mediaH, boxW, boxH) {
  if (!mediaW || !mediaH || !boxW || !boxH) {
    return { x: 0, y: 0, w: boxW, h: boxH };
  }
  const mediaAspect = mediaW / mediaH;
  const boxAspect = boxW / boxH;
  let w = boxW;
  let h = boxH;
  let x = 0;
  let y = 0;
  if (mediaAspect > boxAspect) {
    h = boxW / mediaAspect;
    y = (boxH - h) / 2;
  } else {
    w = boxH * mediaAspect;
    x = (boxW - w) / 2;
  }
  return { x, y, w, h };
}

/**
 * Draws the minimalist editorial sports-science skeleton & foot contact overlay.
 */
export function drawPoseOverlay({
  ctx,
  canvasWidth,
  canvasHeight,
  contentRect,
  landmarks,
  groundY,
  footY,
  phase,
  showSkeleton = true,
  isDarkVideo = true,
  mirrorX = false,
}) {
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  if (!showSkeleton) return;

  const { x: ox, y: oy, w: rw, h: rh } = contentRect;
  const toX = (nx) => ox + (mirrorX ? 1 - nx : nx) * rw;
  const toY = (ny) => oy + ny * rh;

  const isAirborne = phase === "airborne" || phase === "takeoff";
  const accentColor = "#d9481f";
  const tealColor = "#1b6b7a";
  const boneColor = isDarkVideo ? "rgba(255, 255, 255, 0.72)" : "rgba(20, 21, 23, 0.5)";
  const jointColor = isDarkVideo ? "#ffffff" : "#141517";

  // 1. Ground baseline dashed line
  if (Number.isFinite(groundY)) {
    const gy = toY(groundY);
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([7, 6]);
    ctx.moveTo(ox + rw * 0.08, gy);
    ctx.lineTo(ox + rw * 0.92, gy);
    ctx.strokeStyle = isDarkVideo ? "rgba(255, 255, 255, 0.6)" : "rgba(27, 107, 122, 0.65)";
    ctx.lineWidth = 1.75;
    ctx.stroke();

    // Small baseline label positioned cleanly on the right end
    ctx.setLineDash([]);
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = "right";
    ctx.fillStyle = isDarkVideo ? "rgba(255, 255, 255, 0.72)" : "rgba(27, 107, 122, 0.85)";
    ctx.fillText("GROUND REF", ox + rw * 0.92, gy - 7);
    ctx.restore();
  }

  if (!landmarks || landmarks.length < 33) return;

  // 2. Vertical lift vector when airborne
  if (Number.isFinite(groundY) && Number.isFinite(footY) && groundY - footY > 0.008) {
    const gy = toY(groundY);
    const fy = toY(footY);
    const lToe = landmarks[LM.LEFT_FOOT_INDEX];
    const rToe = landmarks[LM.RIGHT_FOOT_INDEX];
    const anchorNx =
      lToe && rToe ? (lToe.x + rToe.x) / 2 : lToe?.x ?? rToe?.x ?? 0.5;
    const vx = toX(anchorNx) + 38;

    ctx.save();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(vx, gy);
    ctx.lineTo(vx, fy);
    ctx.stroke();

    // End ticks
    ctx.beginPath();
    ctx.moveTo(vx - 6, gy);
    ctx.lineTo(vx + 6, gy);
    ctx.moveTo(vx - 6, fy);
    ctx.lineTo(vx + 6, fy);
    ctx.stroke();

    // Subtle elevation fill connector
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = "rgba(217, 72, 31, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(toX(anchorNx), fy);
    ctx.lineTo(vx, fy);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Skeleton connections
  ctx.save();
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";
  for (const [a, b] of POSE_CONNECTIONS) {
    const pa = landmarks[a];
    const pb = landmarks[b];
    if (!pa || !pb) continue;
    if ((pa.visibility ?? 1) < 0.25 || (pb.visibility ?? 1) < 0.25) continue;
    const isFootBone = a >= 27 || b >= 27;
    ctx.strokeStyle = isFootBone ? (isAirborne ? accentColor : tealColor) : boneColor;
    ctx.beginPath();
    ctx.moveTo(toX(pa.x), toY(pa.y));
    ctx.lineTo(toX(pb.x), toY(pb.y));
    ctx.stroke();
  }
  ctx.restore();

  // 4. Joint dots (emphasize heels & toes)
  const majorJoints = [
    LM.LEFT_SHOULDER,
    LM.RIGHT_SHOULDER,
    LM.LEFT_ELBOW,
    LM.RIGHT_ELBOW,
    LM.LEFT_WRIST,
    LM.RIGHT_WRIST,
    LM.LEFT_HIP,
    LM.RIGHT_HIP,
    LM.LEFT_KNEE,
    LM.RIGHT_KNEE,
    LM.LEFT_ANKLE,
    LM.RIGHT_ANKLE,
  ];

  for (const idx of majorJoints) {
    const pt = landmarks[idx];
    if (!pt || (pt.visibility ?? 1) < 0.25) continue;
    ctx.beginPath();
    ctx.arc(toX(pt.x), toY(pt.y), 3.4, 0, Math.PI * 2);
    ctx.fillStyle = jointColor;
    ctx.fill();
  }

  // Head marker
  const nose = landmarks[LM.NOSE];
  if (nose && (nose.visibility ?? 1) > 0.25) {
    ctx.beginPath();
    ctx.arc(toX(nose.x), toY(nose.y), 4.2, 0, Math.PI * 2);
    ctx.fillStyle = isDarkVideo ? "rgba(255,255,255,0.85)" : "rgba(20,21,23,0.75)";
    ctx.fill();
  }

  // Contact foot markers (heels & toes)
  for (const idx of FOOT_INDICES) {
    const pt = landmarks[idx];
    if (!pt || (pt.visibility ?? 1) < 0.25) continue;
    ctx.beginPath();
    ctx.arc(toX(pt.x), toY(pt.y), 5.2, 0, Math.PI * 2);
    ctx.fillStyle = isAirborne ? accentColor : tealColor;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  }
}
