/**
 * Live Camera Jump Tracker & Real-Time State Machine
 * Tracks heels & toes from a live camera stream via MediaPipe VIDEO mode,
 * computes airtime in true wall-clock / frame time (immune to FPS drops),
 * and optionally records the clip simultaneously via MediaRecorder.
 */

import {
  ensurePoseLandmarker,
  extractFootMetrics,
  drawPoseOverlay,
  getContainedRect,
} from "./pose-engine.js";

function liveClamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function livePercentile(values, p) {
  if (!values || values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function pickRecorderMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore probe error
    }
  }
  return "";
}

/**
 * Pure real-time vertical jump state machine (unit-testable without DOM).
 * States: 'searching' | 'calibrating' | 'ready' | 'airborne'
 */
export class LiveJumpDetector {
  constructor(callbacks = {}) {
    this.onTakeoff = callbacks.onTakeoff || (() => {});
    this.onJumpComplete = callbacks.onJumpComplete || (() => {});
    this.reset();
  }

  reset() {
    this.state = "searching"; // 'searching' | 'calibrating' | 'ready' | 'airborne'
    this.calibBuffer = [];
    this.calibProgress = 0;
    this.groundY = null;
    this.bodySpan = null;
    this.thresholdNorm = 0.052;
    this.lastSeenSec = null;
    this.cooldownUntilSec = 0;

    // Takeoff / landing tracking
    this.airConfirmCount = 0;
    this.pendingAirSample = null;
    this.prevSample = null;
    this.recentSamples = [];
    this.takeoffSec = null;
    this.peakNorm = 0;
    this.liveAirTimeSec = 0;
    this.currentNormElev = 0;

    // Measured camera FPS (rolling frame intervals)
    this.frameIntervals = [];
    this.measuredFps = 30;
  }

  recalibrate() {
    this.state = "searching";
    this.calibBuffer = [];
    this.calibProgress = 0;
    this.groundY = null;
    this.bodySpan = null;
    this.airConfirmCount = 0;
    this.pendingAirSample = null;
    this.prevSample = null;
    this.recentSamples = [];
    this.takeoffSec = null;
    this.peakNorm = 0;
    this.liveAirTimeSec = 0;
    this.currentNormElev = 0;
  }

  _recordFrameInterval(tSec) {
    if (this.lastFrameSec !== undefined && tSec > this.lastFrameSec) {
      const dt = tSec - this.lastFrameSec;
      if (dt > 0.002 && dt < 0.25) {
        this.frameIntervals.push(dt);
        if (this.frameIntervals.length > 24) this.frameIntervals.shift();
        const medDt = livePercentile(this.frameIntervals, 0.5);
        if (medDt > 0) {
          this.measuredFps = liveClamp(Math.round(1 / medDt), 15, 240);
        }
      }
    }
    this.lastFrameSec = tSec;
  }

  /**
   * Processes one pose observation.
   * @param {{ tSec: number, footY: number|null, bodySpan: number|null, confidence?: number }} obs
   */
  update(obs) {
    const { tSec, footY, bodySpan } = obs;
    this._recordFrameInterval(tSec);

    const hasPose =
      Number.isFinite(footY) &&
      Number.isFinite(bodySpan) &&
      bodySpan > 0.12 &&
      footY > 0.05 &&
      footY < 0.995;

    if (!hasPose) {
      if (this.lastSeenSec !== null && tSec - this.lastSeenSec > 0.6) {
        if (this.state === "airborne") {
          // Lost pose mid-air for too long -> abort attempt cleanly
          this.state = "ready";
          this.takeoffSec = null;
          this.liveAirTimeSec = 0;
          this.airConfirmCount = 0;
        } else if (this.state === "calibrating") {
          this.calibBuffer = [];
          this.calibProgress = 0;
          this.state = "searching";
        }
      }
      return this.getSnapshot();
    }

    this.lastSeenSec = tSec;

    // 1. SEARCHING -> CALIBRATING
    if (this.state === "searching") {
      this.state = "calibrating";
      this.calibBuffer = [];
      this.calibProgress = 0;
    }

    // 2. CALIBRATING (require ~0.75s steady standing stance)
    if (this.state === "calibrating") {
      this.calibBuffer.push({ t: tSec, footY, bodySpan });
      // Keep trailing 0.9s window so walking into frame naturally resolves
      const cutoff = tSec - 0.9;
      while (this.calibBuffer.length > 0 && this.calibBuffer[0].t < cutoff) {
        this.calibBuffer.shift();
      }

      const elapsed =
        this.calibBuffer.length >= 2
          ? tSec - this.calibBuffer[0].t
          : 0;
      const ys = this.calibBuffer.map((b) => b.footY);
      const spans = this.calibBuffer.map((b) => b.bodySpan);
      const spanMed = livePercentile(spans, 0.5);
      const spread = Math.max(...ys) - Math.min(...ys);
      const isSteady = spread < spanMed * 0.095;

      if (!isSteady) {
        // Keep only the most recent 6 samples to recover quickly once user stops moving
        this.calibBuffer = this.calibBuffer.slice(-6);
        this.calibProgress = 0.12;
      } else {
        this.calibProgress = liveClamp(elapsed / 0.75, 0, 1);
      }

      if (isSteady && this.calibBuffer.length >= 12 && elapsed >= 0.75) {
        const gY = livePercentile(ys, 0.5);
        const deviations = ys.map((y) => Math.abs(gY - y));
        const noise = livePercentile(deviations, 0.85);
        this.groundY = gY;
        this.bodySpan = Math.max(0.18, spanMed);
        this.thresholdNorm = liveClamp((noise * 2.8) / this.bodySpan, 0.048, 0.11);
        this.state = "ready";
        this.calibProgress = 1;
        this.prevSample = { t: tSec, footY, normElev: 0 };
        this.recentSamples = [this.prevSample];
      }
      return this.getSnapshot();
    }

    // 3. READY or AIRBORNE
    const normElev = (this.groundY - footY) / Math.max(0.18, this.bodySpan);
    this.currentNormElev = normElev;
    const sample = { t: tSec, footY, normElev };

    if (this.state === "ready") {
      this.recentSamples.push(sample);
      if (this.recentSamples.length > 10) this.recentSamples.shift();

      if (tSec < this.cooldownUntilSec) {
        this.prevSample = sample;
        this.airConfirmCount = 0;
        this.pendingAirSample = null;
        return this.getSnapshot();
      }

      if (normElev >= this.thresholdNorm) {
        this.airConfirmCount += 1;
        if (this.airConfirmCount === 1) {
          this.pendingAirSample = sample;
        }
        if (this.airConfirmCount >= 2) {
          // Refine takeoff backwards to actual ground departure (normElev ≈ 0)
          // using the rising edge before threshold confirmation to avoid systematic bias.
          const firstAir = this.pendingAirSample || sample;
          let toSec = firstAir.t;
          const zeroLevel = Math.min(0.008, this.thresholdNorm * 0.2);

          // Search backward through recentSamples from firstAir for the last sample <= zeroLevel
          let foundIdx = -1;
          for (let i = this.recentSamples.length - 1; i >= 0; i--) {
            if (this.recentSamples[i].t >= firstAir.t) continue;
            if (this.recentSamples[i].normElev <= zeroLevel) {
              foundIdx = i;
              break;
            }
          }

          if (foundIdx >= 0 && foundIdx < this.recentSamples.length - 1) {
            const gPt = this.recentSamples[foundIdx];
            const liftPt = this.recentSamples[foundIdx + 1];
            if (liftPt.normElev > gPt.normElev && liftPt.t > gPt.t) {
              const frac = (zeroLevel - gPt.normElev) / (liftPt.normElev - gPt.normElev);
              const candidate = gPt.t + liveClamp(frac, 0, 1) * (liftPt.t - gPt.t);
              // Safety clamp: don't pull takeoff further back than 140ms before threshold crossing
              toSec = Math.max(firstAir.t - 0.14, candidate);
            }
          } else if (
            this.prevSample &&
            firstAir.t > this.prevSample.t &&
            firstAir.normElev > this.prevSample.normElev
          ) {
            const frac =
              (this.thresholdNorm - this.prevSample.normElev) /
              (firstAir.normElev - this.prevSample.normElev);
            toSec =
              this.prevSample.t +
              liveClamp(frac, 0, 1) * (firstAir.t - this.prevSample.t);
          }

          this.state = "airborne";
          this.takeoffSec = toSec;
          this.peakNorm = Math.max(firstAir.normElev, normElev);
          this.liveAirTimeSec = Math.max(0, tSec - toSec);
          this.airConfirmCount = 0;
          this.pendingAirSample = null;
          this.prevSample = sample;
          this.onTakeoff({ takeoffSec: toSec });
        }
      } else {
        this.airConfirmCount = 0;
        this.pendingAirSample = null;
        this.prevSample = sample;
        // Very gentle baseline tracking when standing quietly
        if (Math.abs(normElev) < this.thresholdNorm * 0.45) {
          this.groundY = this.groundY * 0.985 + footY * 0.015;
          if (Math.abs(bodySpan - this.bodySpan) / this.bodySpan < 0.25) {
            this.bodySpan = this.bodySpan * 0.985 + bodySpan * 0.015;
          }
        }
      }
      return this.getSnapshot();
    }

    if (this.state === "airborne") {
      this.peakNorm = Math.max(this.peakNorm, normElev);
      this.liveAirTimeSec = Math.max(0, tSec - this.takeoffSec);

      const landThreshold = this.thresholdNorm * 0.9;
      if (normElev < landThreshold) {
        // Project downward descent slope smoothly to ground level (normElev = 0)
        const prev = this.prevSample;
        let ldSec = tSec;
        if (prev && tSec > prev.t && prev.normElev > normElev) {
          const dt = tSec - prev.t;
          const zeroLevel = Math.min(0.008, this.thresholdNorm * 0.2);
          const frac = (prev.normElev - zeroLevel) / (prev.normElev - normElev);
          // Clamp extrapolation safely within [0, 2.5 frames] so noisy slope never exaggerates airtime
          ldSec = prev.t + liveClamp(frac, 0, 2.5) * dt;
        }

        const airTimeSec = ldSec - this.takeoffSec;
        const validJump =
          airTimeSec >= 0.16 &&
          airTimeSec <= 1.25 &&
          this.peakNorm >= Math.max(this.thresholdNorm * 1.45, 0.075);

        const toSec = this.takeoffSec;
        const peakN = this.peakNorm;
        this.state = "ready";
        this.takeoffSec = null;
        this.peakNorm = 0;
        this.liveAirTimeSec = 0;
        this.cooldownUntilSec = tSec + 0.42;
        this.prevSample = sample;
        this.recentSamples = [sample];

        if (validJump) {
          this.onJumpComplete({
            takeoffSec: toSec,
            landingSec: ldSec,
            airTimeSec,
            peakNorm: peakN,
            measuredFps: this.measuredFps,
          });
        }
        return this.getSnapshot();
      }

      this.prevSample = sample;
      return this.getSnapshot();
    }

    return this.getSnapshot();
  }

  getSnapshot() {
    return {
      state: this.state,
      calibProgress: this.calibProgress,
      groundY: this.groundY,
      bodySpan: this.bodySpan,
      thresholdNorm: this.thresholdNorm,
      normElev: this.currentNormElev,
      takeoffSec: this.takeoffSec,
      liveAirTimeSec: this.liveAirTimeSec,
      measuredFps: this.measuredFps,
    };
  }
}

/**
 * Scrolling real-time foot elevation sparkline canvas (last 4 seconds).
 */
export class LiveSparkline {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.points = []; // { t, normElev, airborne }
    this.thresholdNorm = 0.052;
    this.windowSec = 4.0;
    this.width = 300;
    this.height = 96;
    this.resize();
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(160, Math.floor(rect.width));
    this.height = Math.max(72, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear() {
    this.points = [];
    this.render();
  }

  push(tSec, normElev, airborne, thresholdNorm) {
    if (Number.isFinite(thresholdNorm)) {
      this.thresholdNorm = thresholdNorm;
    }
    this.points.push({ t: tSec, v: Number.isFinite(normElev) ? normElev : 0, airborne });
    const cutoff = tSec - this.windowSec;
    while (this.points.length > 0 && this.points[0].t < cutoff) {
      this.points.shift();
    }
    this.render(tSec);
  }

  render(nowSec) {
    const ctx = this.ctx;
    const { width: w, height: h } = this;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#faf9f6";
    ctx.fillRect(0, 0, w, h);

    const padX = 8;
    const padY = 10;
    const pw = w - padX * 2;
    const ph = h - padY * 2;

    let maxV = 0.32;
    for (const p of this.points) {
      if (p.v > maxV) maxV = p.v;
    }
    maxV *= 1.15;
    const minV = -0.05;
    const toY = (v) => padY + ph - ((liveClamp(v, minV, maxV) - minV) / (maxV - minV)) * ph;

    // Ground baseline
    const zeroY = toY(0);
    ctx.strokeStyle = "rgba(20, 21, 23, 0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, zeroY);
    ctx.lineTo(padX + pw, zeroY);
    ctx.stroke();

    // Threshold dashed line
    const ty = toY(this.thresholdNorm);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(27, 107, 122, 0.38)";
    ctx.beginPath();
    ctx.moveTo(padX, ty);
    ctx.lineTo(padX + pw, ty);
    ctx.stroke();
    ctx.restore();

    if (this.points.length < 2) return;
    const endT = nowSec ?? this.points[this.points.length - 1].t;
    const startT = endT - this.windowSec;
    const toX = (t) => padX + ((t - startT) / this.windowSec) * pw;

    // Airborne shading
    ctx.fillStyle = "rgba(217, 72, 31, 0.12)";
    let inShade = false;
    let sx = 0;
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      const px = toX(p.t);
      if (p.airborne && !inShade) {
        inShade = true;
        sx = px;
      } else if (!p.airborne && inShade) {
        ctx.fillRect(sx, padY, Math.max(1, px - sx), ph);
        inShade = false;
      }
    }
    if (inShade) {
      ctx.fillRect(sx, padY, padX + pw - sx, ph);
    }

    // Elevation stroke
    ctx.strokeStyle = "#141517";
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      const px = toX(p.t);
      const py = toY(p.v);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
}

/**
 * Manages live camera stream, MediaPipe VIDEO pose loop, recording, and audio cues.
 */
export class LiveCameraController {
  constructor(options) {
    this.video = options.video;
    this.overlay = options.overlay;
    this.overlayCtx = options.overlay.getContext("2d");
    this.sparkline = options.sparkline || null;

    this.facingMode = "environment";
    this.modelVariant = "lite";
    this.showSkeleton = true;
    this.soundEnabled = false;

    this.stream = null;
    this.landmarker = null;
    this.running = false;
    this.rafId = null;
    this.lastVideoTime = -1;
    this.lastDetectMs = 0;
    this.startWallMs = 0;
    this.audioCtx = null;

    // Recording
    this.recorder = null;
    this.recordedChunks = [];
    this.recordedBlob = null;
    this.recordedFile = null;
    this.isRecording = false;
    this.recordStartMs = 0;

    // Callbacks
    this.onStateChange = options.onStateChange || (() => {});
    this.onStatusText = options.onStatusText || (() => {});
    this.onJumpComplete = options.onJumpComplete || (() => {});
    this.onRecordingChange = options.onRecordingChange || (() => {});
    this.onError = options.onError || (() => {});

    this.detector = new LiveJumpDetector({
      onTakeoff: () => {
        if (this.soundEnabled) this._playTone(440, 0.06, 0.08);
      },
      onJumpComplete: (jump) => {
        if (this.soundEnabled) {
          this._playTone(587.33, 0.07, 0.1);
          setTimeout(() => this._playTone(880, 0.11, 0.12), 75);
        }
        this.onJumpComplete(jump);
      },
    });
  }

  _playTone(freq, durationSec, gainLevel = 0.08) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.audioCtx) this.audioCtx = new AC();
      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume().catch(() => {});
      }
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(gainLevel, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        this.audioCtx.currentTime + durationSec
      );
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + durationSec);
    } catch {
      // Audio blocked or unsupported
    }
  }

  unlockAudio() {
    if (this.soundEnabled) {
      this._playTone(520, 0.04, 0.02);
    }
  }

  get isMirrored() {
    return this.facingMode === "user";
  }

  async start({ modelVariant = "lite", facingMode } = {}) {
    this.modelVariant = modelVariant;
    if (facingMode) this.facingMode = facingMode;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onError(
        "Camera access isn't available here. Live tracking requires HTTPS (or localhost) in Safari, Chrome, or Edge."
      );
      return false;
    }

    this.onStatusText("Requesting camera access…");
    try {
      await this._openStream();
    } catch (err) {
      console.error("Camera error:", err);
      const msg =
        err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError"
          ? "Camera permission was denied. Allow camera access in your browser settings and try again."
          : err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError"
          ? "No camera was found on this device. You can still upload a jump video."
          : "Could not start the camera stream. Try closing other apps using the camera.";
      this.onError(msg);
      return false;
    }

    this.detector.reset();
    this.sparkline?.clear();
    this.startWallMs = performance.now();
    this.lastVideoTime = -1;
    this.lastDetectMs = 0;

    try {
      const { landmarker, delegate } = await ensurePoseLandmarker(
        this.modelVariant,
        (txt) => this.onStatusText(txt),
        "VIDEO"
      );
      this.landmarker = landmarker;
      this.onStatusText(`Live AI ready (${delegate})`);
    } catch (err) {
      console.error("MediaPipe live init failed:", err);
      this.stop();
      this.onError(
        "Couldn't load the AI pose model right now. Check your connection and try again, or upload a video."
      );
      return false;
    }

    this.running = true;
    this._loop();
    return true;
  }

  async _openStream() {
    this._stopStreamTracks();
    const constraints = {
      video: {
        facingMode: { ideal: this.facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 60, min: 24 },
      },
      audio: false,
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.stream = stream;
    this.video.srcObject = stream;
    this.video.classList.toggle("is-mirrored", this.isMirrored);
    await this.video.play();
  }

  async flipCamera() {
    if (this.isRecording) this.stopRecording();
    this.facingMode = this.facingMode === "environment" ? "user" : "environment";
    this.detector.recalibrate();
    this.sparkline?.clear();
    try {
      await this._openStream();
      this.lastVideoTime = -1;
      this.onStatusText(
        this.facingMode === "user" ? "Front camera active" : "Back camera active"
      );
    } catch (err) {
      console.warn("Flip camera failed:", err);
      this.facingMode = this.facingMode === "environment" ? "user" : "environment";
      this.video.classList.toggle("is-mirrored", this.isMirrored);
    }
  }

  recalibrate() {
    this.detector.recalibrate();
    this.sparkline?.clear();
  }

  startRecording() {
    if (!this.stream || this.isRecording) return false;
    if (typeof MediaRecorder === "undefined") {
      this.onStatusText("Recording isn't supported in this browser — live tracking still works.");
      return false;
    }

    const mime = pickRecorderMimeType();
    this.recordedChunks = [];
    this.recordedBlob = null;
    this.recordedFile = null;

    try {
      this.recorder = mime
        ? new MediaRecorder(this.stream, { mimeType: mime })
        : new MediaRecorder(this.stream);
    } catch {
      this.recorder = new MediaRecorder(this.stream);
    }

    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.recordedChunks.push(ev.data);
      }
    };

    this.recorder.onstop = () => {
      const actualMime = this.recorder?.mimeType || mime || "video/webm";
      const ext = actualMime.includes("mp4") ? "mp4" : "webm";
      if (this.recordedChunks.length > 0) {
        this.recordedBlob = new Blob(this.recordedChunks, { type: actualMime });
        const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        this.recordedFile = new File([this.recordedBlob], `apex-live-${stamp}.${ext}`, {
          type: actualMime,
        });
      }
      this.isRecording = false;
      this.onRecordingChange({
        isRecording: false,
        elapsedSec: (performance.now() - this.recordStartMs) / 1000,
        hasClip: Boolean(this.recordedFile),
        file: this.recordedFile,
      });
    };

    this.recordStartMs = performance.now();
    this.isRecording = true;
    this.recorder.start(250);
    this.onRecordingChange({
      isRecording: true,
      elapsedSec: 0,
      hasClip: false,
      file: null,
    });
    return true;
  }

  stopRecording() {
    if (!this.isRecording || !this.recorder) return;
    try {
      if (this.recorder.state !== "inactive") {
        this.recorder.stop();
      }
    } catch {
      this.isRecording = false;
      this.onRecordingChange({
        isRecording: false,
        elapsedSec: 0,
        hasClip: Boolean(this.recordedFile),
        file: this.recordedFile,
      });
    }
  }

  _resizeOverlay() {
    const parent = this.overlay.parentElement;
    if (!parent) return { w: 1, h: 1 };
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (
      this.overlay.width !== Math.floor(w * dpr) ||
      this.overlay.height !== Math.floor(h * dpr)
    ) {
      this.overlay.width = Math.floor(w * dpr);
      this.overlay.height = Math.floor(h * dpr);
    }
    this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  _loop() {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(() => this._loop());

    if (this.video.readyState < 2 || !this.landmarker) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;

    const nowMs = performance.now();
    // Strictly monotonic ms timestamp required by MediaPipe VIDEO mode
    const detectMs = Math.max(this.lastDetectMs + 1, Math.round(nowMs));
    this.lastDetectMs = detectMs;
    const tSec = (nowMs - this.startWallMs) / 1000;

    let landmarks = null;
    let metrics = null;
    try {
      const result = this.landmarker.detectForVideo(this.video, detectMs);
      if (result?.landmarks?.length > 0) {
        landmarks = result.landmarks[0];
        metrics = extractFootMetrics(landmarks);
      }
    } catch (err) {
      console.warn("Live pose frame skipped:", err);
    }

    const snap = this.detector.update({
      tSec,
      footY: metrics?.lowestY ?? null,
      bodySpan: metrics?.bodySpan ?? null,
      confidence: metrics?.confidence ?? 0,
    });

    if (this.sparkline && snap.groundY !== null) {
      this.sparkline.push(
        tSec,
        snap.normElev,
        snap.state === "airborne",
        snap.thresholdNorm
      );
    }

    const { w, h } = this._resizeOverlay();
    const contentRect = getContainedRect(
      this.video.videoWidth || w,
      this.video.videoHeight || h,
      w,
      h
    );

    drawPoseOverlay({
      ctx: this.overlayCtx,
      canvasWidth: w,
      canvasHeight: h,
      contentRect,
      landmarks,
      groundY: snap.groundY,
      footY: metrics?.lowestY ?? null,
      phase: snap.state === "airborne" ? "airborne" : "grounded",
      showSkeleton: this.showSkeleton,
      isDarkVideo: true,
      mirrorX: this.isMirrored,
    });

    this.onStateChange({
      ...snap,
      isRecording: this.isRecording,
      recordElapsedSec: this.isRecording
        ? (nowMs - this.recordStartMs) / 1000
        : 0,
    });
  }

  _stopStreamTracks() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore stop errors
        }
      });
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.isRecording) {
      this.stopRecording();
    }
    this._stopStreamTracks();
    this.overlayCtx.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }
}
