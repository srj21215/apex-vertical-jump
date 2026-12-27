/**
 * APEX Vertical Jump Lab — Main Application Controller
 */

import {
  computeJumpMetrics,
  formatJumpValue,
  formatTimestamp,
} from "./physics.js";
import {
  analyzeVideoWithAI,
  drawPoseOverlay,
  getContainedRect,
} from "./pose-engine.js";
import {
  SAMPLE_CONFIG,
  buildSampleAnalysis,
  drawSampleFrame,
} from "./sample-jump.js";
import { ElevationTimeline } from "./timeline-chart.js";
import { LiveCameraController, LiveSparkline } from "./live-tracker.js";

const STORAGE_KEY = "apex_jump_history_v1";

const el = {
  brandHomeBtn: document.getElementById("brand-home-btn"),
  aiStatusPill: document.getElementById("ai-status-pill"),
  aiStatusText: document.getElementById("ai-status-text"),
  unitInBtn: document.getElementById("unit-in-btn"),
  unitCmBtn: document.getElementById("unit-cm-btn"),
  openHistoryBtn: document.getElementById("open-history-btn"),
  historyCountBadge: document.getElementById("history-count-badge"),

  // iOS install tip
  iosInstallBanner: document.getElementById("ios-install-banner"),
  iosInstallDismiss: document.getElementById("ios-install-dismiss"),

  // Upload view
  uploadView: document.getElementById("upload-view"),
  dropzone: document.getElementById("dropzone"),
  browseVideoBtn: document.getElementById("browse-video-btn"),
  openLiveBtn: document.getElementById("open-live-btn"),
  trySampleBtn: document.getElementById("try-sample-btn"),
  videoFileInput: document.getElementById("video-file-input"),
  heroExampleVal: document.getElementById("hero-example-val"),

  // Live camera view
  liveView: document.getElementById("live-view"),
  liveStatusBadge: document.getElementById("live-status-badge"),
  liveToggleSkeletonBtn: document.getElementById("live-toggle-skeleton-btn"),
  liveFlipBtn: document.getElementById("live-flip-btn"),
  liveExitBtn: document.getElementById("live-exit-btn"),
  liveVideo: document.getElementById("live-video"),
  liveOverlay: document.getElementById("live-overlay"),
  livePhaseBadge: document.getElementById("live-phase-badge"),
  liveRecPill: document.getElementById("live-rec-pill"),
  liveRecTimer: document.getElementById("live-rec-timer"),
  liveFpsChip: document.getElementById("live-fps-chip"),
  liveResultBanner: document.getElementById("live-result-banner"),
  liveBannerVal: document.getElementById("live-banner-val"),
  liveBannerUnit: document.getElementById("live-banner-unit"),
  liveBannerMeta: document.getElementById("live-banner-meta"),
  liveCalibBar: document.getElementById("live-calib-bar"),
  liveCalibText: document.getElementById("live-calib-text"),
  liveCalibFill: document.getElementById("live-calib-fill"),
  liveErrorOverlay: document.getElementById("live-error-overlay"),
  liveErrorTitle: document.getElementById("live-error-title"),
  liveErrorMsg: document.getElementById("live-error-msg"),
  liveRetryBtn: document.getElementById("live-retry-btn"),
  liveFallbackUploadBtn: document.getElementById("live-fallback-upload-btn"),
  liveRecordBtn: document.getElementById("live-record-btn"),
  liveRecordLabel: document.getElementById("live-record-label"),
  liveRecalibrateBtn: document.getElementById("live-recalibrate-btn"),
  liveSoundBtn: document.getElementById("live-sound-btn"),
  liveAutosaveBtn: document.getElementById("live-autosave-btn"),
  liveClipBar: document.getElementById("live-clip-bar"),
  liveClipInfo: document.getElementById("live-clip-info"),
  liveAnalyzeClipBtn: document.getElementById("live-analyze-clip-btn"),
  liveDownloadClipBtn: document.getElementById("live-download-clip-btn"),
  liveHintText: document.getElementById("live-hint-text"),
  liveSparklineCanvas: document.getElementById("live-sparkline-canvas"),
  liveMarginPill: document.getElementById("live-margin-pill"),
  liveHeightVal: document.getElementById("live-height-val"),
  liveHeightUnit: document.getElementById("live-height-unit"),
  liveHeightAlt: document.getElementById("live-height-alt"),
  liveAirtimeVal: document.getElementById("live-airtime-val"),
  liveVelocityVal: document.getElementById("live-velocity-val"),
  liveApexVal: document.getElementById("live-apex-val"),
  liveBestVal: document.getElementById("live-best-val"),
  liveAvgVal: document.getElementById("live-avg-val"),
  liveCountVal: document.getElementById("live-count-val"),
  liveModelSelect: document.getElementById("live-model-select"),
  liveOpenHistoryBtn: document.getElementById("live-open-history-btn"),
  liveRecentList: document.getElementById("live-recent-list"),

  // Analyzer view
  analyzerView: document.getElementById("analyzer-view"),
  clipFilename: document.getElementById("clip-filename"),
  sourceBadge: document.getElementById("source-badge"),
  toggleSkeletonBtn: document.getElementById("toggle-skeleton-btn"),
  reanalyzeBtn: document.getElementById("reanalyze-btn"),
  loadNewBtn: document.getElementById("load-new-btn"),

  viewport: document.getElementById("viewport"),
  videoEl: document.getElementById("video-el"),
  sampleCanvas: document.getElementById("sample-canvas"),
  overlayCanvas: document.getElementById("overlay-canvas"),
  phaseBadge: document.getElementById("phase-badge"),
  timeChip: document.getElementById("time-chip"),

  analysisOverlay: document.getElementById("analysis-overlay"),
  analysisTitle: document.getElementById("analysis-title"),
  analysisSub: document.getElementById("analysis-sub"),
  analysisProgressFill: document.getElementById("analysis-progress-fill"),
  cancelAnalysisBtn: document.getElementById("cancel-analysis-btn"),

  prevFrameBtn: document.getElementById("prev-frame-btn"),
  playPauseBtn: document.getElementById("play-pause-btn"),
  nextFrameBtn: document.getElementById("next-frame-btn"),
  playbackRateSelect: document.getElementById("playback-rate-select"),
  setTakeoffBtn: document.getElementById("set-takeoff-btn"),
  setLandingBtn: document.getElementById("set-landing-btn"),

  timelineCanvas: document.getElementById("timeline-canvas"),
  jumpsPicker: document.getElementById("jumps-picker"),
  jumpsPickerList: document.getElementById("jumps-picker-list"),

  // Results panel
  marginPill: document.getElementById("margin-pill"),
  heightPrimaryVal: document.getElementById("height-primary-val"),
  heightPrimaryUnit: document.getElementById("height-primary-unit"),
  heightSecondaryVal: document.getElementById("height-secondary-val"),
  airtimeVal: document.getElementById("airtime-val"),
  velocityVal: document.getElementById("velocity-val"),
  apexVal: document.getElementById("apex-val"),
  takeoffTimeVal: document.getElementById("takeoff-time-val"),
  landingTimeVal: document.getElementById("landing-time-val"),
  qualityWarning: document.getElementById("quality-warning"),
  qualityWarningText: document.getElementById("quality-warning-text"),
  benchmarkTier: document.getElementById("benchmark-tier"),
  benchmarkFill: document.getElementById("benchmark-fill"),
  benchmarkTicks: document.getElementById("benchmark-ticks"),
  saveJumpBtn: document.getElementById("save-jump-btn"),
  copySummaryBtn: document.getElementById("copy-summary-btn"),

  // Settings
  slowmoSelect: document.getElementById("slowmo-select"),
  captureFpsInput: document.getElementById("capture-fps-input"),
  modelVariantSelect: document.getElementById("model-variant-select"),
  jumpLabelInput: document.getElementById("jump-label-input"),

  // Physics breakdown
  eqHeightBlock: document.getElementById("eq-height-block"),
  eqVelocityBlock: document.getElementById("eq-velocity-block"),
  sensitivityTbody: document.getElementById("sensitivity-tbody"),

  // History drawer
  drawerBackdrop: document.getElementById("drawer-backdrop"),
  historyDrawer: document.getElementById("history-drawer"),
  closeHistoryBtn: document.getElementById("close-history-btn"),
  statBest: document.getElementById("stat-best"),
  statAvg: document.getElementById("stat-avg"),
  statCount: document.getElementById("stat-count"),
  historyList: document.getElementById("history-list"),
  clearHistoryBtn: document.getElementById("clear-history-btn"),
  exportCsvBtn: document.getElementById("export-csv-btn"),

  toast: document.getElementById("toast"),
};

const state = {
  mode: "idle", // 'idle' | 'sample' | 'video'
  unit: "in", // 'in' | 'cm'
  showSkeleton: true,
  objectUrl: null,
  clipName: "",
  sourceType: "sample", // 'sample' | 'ai' | 'adjusted' | 'manual'
  duration: 0,
  currentTime: 0,
  isPlaying: false,
  playbackRate: 0.25,
  slowMoFactor: 1,
  captureFps: 60,
  modelVariant: "lite",

  // Analysis data
  samples: [],
  groundY: null,
  thresholdNorm: 0.045,
  jumps: [],
  activeJumpIdx: 0,
  takeoffSec: null,
  landingSec: null,

  // Lifecycle
  abortController: null,
  sampleRafId: null,
  sampleLastTs: null,
  toastTimer: null,
  history: loadHistory(),
};

const sampleCtx = el.sampleCanvas.getContext("2d");
const overlayCtx = el.overlayCanvas.getContext("2d");

const timeline = new ElevationTimeline(el.timelineCanvas, {
  onSeek: (t) => seekTo(t),
  onTakeoffChange: (t) => {
    state.takeoffSec = t;
    if (state.sourceType === "ai") {
      state.sourceType = "adjusted";
      updateSourceBadge();
    }
    syncUI();
  },
  onLandingChange: (t) => {
    state.landingSec = t;
    if (state.sourceType === "ai") {
      state.sourceType = "adjusted";
      updateSourceBadge();
    }
    syncUI();
  },
});

/* ==========================================================================
   Helpers
   ========================================================================== */

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add("is-visible");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.toast.classList.remove("is-visible");
  }, 2600);
}

function setAIStatus(mode, text) {
  el.aiStatusPill.dataset.state = mode;
  el.aiStatusText.textContent = text;
}

function updateSourceBadge() {
  const map = {
    ai: { label: "AI Pose · MediaPipe", key: "ai" },
    adjusted: { label: "AI + Refined", key: "adjusted" },
    sample: { label: "Sample Demo (Synthetic)", key: "sample" },
    manual: { label: "Manual Timing", key: "manual" },
  };
  const info = map[state.sourceType] || map.manual;
  el.sourceBadge.dataset.source = info.key;
  el.sourceBadge.textContent = info.label;
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.history));
  } catch {
    // Ignore storage quota issues
  }
}

function getNearestSample(t) {
  const { samples } = state;
  if (!samples || samples.length === 0) return null;
  // Binary search nearest sample timestamp
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(samples[lo - 1].t - t) < Math.abs(samples[lo].t - t)) {
    return samples[lo - 1];
  }
  return samples[lo];
}

function getPhaseAtTime(t) {
  const { takeoffSec, landingSec } = state;
  if (takeoffSec === null || landingSec === null) return "grounded";
  const eps = 1 / Math.max(24, state.captureFps);
  if (Math.abs(t - takeoffSec) <= eps * 1.1) return "takeoff";
  if (Math.abs(t - landingSec) <= eps * 1.1) return "landing";
  if (t > takeoffSec && t < landingSec) return "airborne";
  return "grounded";
}

function resizeOverlayCanvas() {
  const rect = el.viewport.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));

  if (
    el.overlayCanvas.width !== Math.floor(w * dpr) ||
    el.overlayCanvas.height !== Math.floor(h * dpr)
  ) {
    el.overlayCanvas.width = Math.floor(w * dpr);
    el.overlayCanvas.height = Math.floor(h * dpr);
  }
  overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (
    state.mode === "sample" &&
    (el.sampleCanvas.width !== Math.floor(w * dpr) ||
      el.sampleCanvas.height !== Math.floor(h * dpr))
  ) {
    el.sampleCanvas.width = Math.floor(w * dpr);
    el.sampleCanvas.height = Math.floor(h * dpr);
  }
  sampleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h };
}

/* ==========================================================================
   Rendering Stage + Overlay + Telemetry
   ========================================================================== */

function renderFrame() {
  if (state.mode === "idle") return;
  const { w, h } = resizeOverlayCanvas();
  const t = state.currentTime;
  const phase = getPhaseAtTime(t);

  let contentRect = { x: 0, y: 0, w, h };
  let sample = getNearestSample(t);
  let footY = sample?.footY ?? sample?.rawFootY ?? null;

  if (state.mode === "sample") {
    const livePose = drawSampleFrame(sampleCtx, w, h, t);
    sample = { landmarks: livePose.landmarks };
    footY = livePose.footY;
  } else if (state.mode === "video") {
    contentRect = getContainedRect(
      el.videoEl.videoWidth || w,
      el.videoEl.videoHeight || h,
      w,
      h
    );
  }

  drawPoseOverlay({
    ctx: overlayCtx,
    canvasWidth: w,
    canvasHeight: h,
    contentRect,
    landmarks: sample?.landmarks ?? null,
    groundY: state.groundY,
    footY,
    phase,
    showSkeleton: state.showSkeleton,
    isDarkVideo: state.mode === "video",
  });

  // Update phase badge & live frame chip
  el.phaseBadge.dataset.phase = phase;
  el.phaseBadge.textContent =
    phase === "airborne"
      ? "Airborne"
      : phase === "takeoff"
      ? "Takeoff"
      : phase === "landing"
      ? "Landing"
      : "Grounded";

  const frameNum = Math.round(t * state.captureFps);
  el.timeChip.textContent = `${t.toFixed(3)} s · F${frameNum}`;
}

function renderResults() {
  const metrics = computeJumpMetrics({
    takeoffSec: state.takeoffSec,
    landingSec: state.landingSec,
    slowMoFactor: state.slowMoFactor,
    captureFps: state.captureFps,
  });

  el.heightPrimaryUnit.textContent = state.unit;

  if (!metrics) {
    el.heightPrimaryVal.textContent = "—";
    el.heightSecondaryVal.textContent = "Mark takeoff and landing frames to compute height";
    el.marginPill.textContent = "—";
    el.airtimeVal.textContent = "—";
    el.velocityVal.textContent = "—";
    el.apexVal.textContent = "—";
    el.takeoffTimeVal.textContent = formatTimestamp(state.takeoffSec);
    el.landingTimeVal.textContent = formatTimestamp(state.landingSec);
    el.benchmarkTier.textContent = "—";
    el.benchmarkFill.style.width = "0%";
    el.qualityWarning.hidden = true;
    el.eqHeightBlock.innerHTML = `<div class="eq-caption">Vertical Height</div>h = ⅛ · g · t²`;
    el.eqVelocityBlock.innerHTML = `<div class="eq-caption">Takeoff Velocity</div>v₀ = ½ · g · t`;
    el.sensitivityTbody.innerHTML = "";
    el.saveJumpBtn.disabled = true;
    el.copySummaryBtn.disabled = true;
    return;
  }

  el.saveJumpBtn.disabled = false;
  el.copySummaryBtn.disabled = false;

  const isMetric = state.unit === "cm";
  el.heightPrimaryVal.textContent = formatJumpValue(metrics, state.unit, 1);
  el.marginPill.textContent = isMetric
    ? `±${metrics.marginCm.toFixed(1)} cm`
    : `±${metrics.marginIn.toFixed(1)} in`;

  el.heightSecondaryVal.textContent = isMetric
    ? `${metrics.heightIn.toFixed(1)} in · ${metrics.heightM.toFixed(3)} m`
    : `${metrics.heightCm.toFixed(1)} cm · ${metrics.heightM.toFixed(3)} m`;

  el.airtimeVal.textContent = `${metrics.airTimeSec.toFixed(3)} s`;
  el.velocityVal.textContent = isMetric
    ? `${metrics.takeoffVelocityMs.toFixed(2)} m/s`
    : `${metrics.takeoffVelocityMph.toFixed(1)} mph`;
  el.apexVal.textContent = `${metrics.apexTimeSec.toFixed(3)} s`;

  el.takeoffTimeVal.textContent = `${metrics.takeoffSec.toFixed(3)} s`;
  el.landingTimeVal.textContent = `${metrics.landingSec.toFixed(3)} s`;

  el.benchmarkTier.textContent = metrics.benchmark.tier;
  el.benchmarkFill.style.width = `${Math.max(4, Math.min(100, metrics.benchmark.pct)).toFixed(1)}%`;
  el.benchmarkTicks.innerHTML = isMetric
    ? `<span>30 cm</span><span>50 cm</span><span>70 cm</span><span>90+ cm</span>`
    : `<span>12 in</span><span>20 in</span><span>28 in</span><span>36+ in</span>`;

  if (metrics.warnings.length > 0) {
    el.qualityWarning.hidden = false;
    el.qualityWarningText.textContent = metrics.warnings[0];
  } else {
    el.qualityWarning.hidden = true;
  }

  // Live substituted physics equations
  const tStr = metrics.airTimeSec.toFixed(3);
  const gStr = metrics.gravity.toFixed(5);
  const slowMoNote =
    metrics.slowMoFactor > 1
      ? `<br/>t = ${metrics.playbackDuration.toFixed(3)} s ÷ ${metrics.slowMoFactor}× = <strong>${tStr} s</strong>`
      : "";

  el.eqHeightBlock.innerHTML =
    `<div class="eq-caption">Vertical Height from Airtime</div>` +
    `h = ⅛ · g · t²${slowMoNote}<br/>` +
    `h = 0.125 × ${gStr} × (${tStr})²<br/>` +
    `h = <strong>${metrics.heightM.toFixed(4)} m</strong> (${metrics.heightCm.toFixed(1)} cm / ${metrics.heightIn.toFixed(1)} in)`;

  el.eqVelocityBlock.innerHTML =
    `<div class="eq-caption">Takeoff &amp; Impact Velocity</div>` +
    `v₀ = ½ · g · t = 0.5 × ${gStr} × ${tStr}<br/>` +
    `v₀ = <strong>${metrics.takeoffVelocityMs.toFixed(2)} m/s</strong> (${metrics.takeoffVelocityMph.toFixed(1)} mph)<br/>` +
    `t_apex = t / 2 = <strong>${metrics.apexTimeSec.toFixed(3)} s</strong>`;

  // Frame sensitivity table
  el.sensitivityTbody.innerHTML = metrics.sensitivity
    .map((row) => {
      const hVal = isMetric
        ? `${row.heightCm.toFixed(1)} cm`
        : `${row.heightIn.toFixed(1)} in`;
      return `<tr class="${row.offset === 0 ? "is-center" : ""}">
        <td>${row.label}</td>
        <td>${row.airTimeSec.toFixed(3)} s</td>
        <td>${hVal}</td>
      </tr>`;
    })
    .join("");
}

function renderJumpsPicker() {
  if (!state.jumps || state.jumps.length <= 1) {
    el.jumpsPicker.hidden = true;
    return;
  }
  el.jumpsPicker.hidden = false;
  el.jumpsPickerList.innerHTML = state.jumps
    .map((j, idx) => {
      const m = computeJumpMetrics({
        takeoffSec: j.takeoffSec,
        landingSec: j.landingSec,
        slowMoFactor: state.slowMoFactor,
        captureFps: state.captureFps,
      });
      const label = m
        ? `#${idx + 1} · ${formatJumpValue(m, state.unit, 1)} ${state.unit}`
        : `#${idx + 1}`;
      return `<button type="button" class="jump-pill" data-jump-idx="${idx}" aria-pressed="${
        idx === state.activeJumpIdx
      }">${label}</button>`;
    })
    .join("");

  el.jumpsPickerList.querySelectorAll(".jump-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.jumpIdx);
      const jump = state.jumps[idx];
      if (!jump) return;
      state.activeJumpIdx = idx;
      state.takeoffSec = jump.takeoffSec;
      state.landingSec = jump.landingSec;
      seekTo(jump.takeoffSec);
      renderJumpsPicker();
      syncUI();
    });
  });
}

function syncUI() {
  timeline.setState({
    duration: state.duration || 1,
    samples: state.samples,
    thresholdNorm: state.thresholdNorm,
    currentTime: state.currentTime,
    takeoffSec: state.takeoffSec,
    landingSec: state.landingSec,
  });
  renderFrame();
  renderResults();
  renderJumpsPicker();
}

/* ==========================================================================
   Playback & Seeking
   ========================================================================== */

function stopPlayback() {
  state.isPlaying = false;
  el.playPauseBtn.textContent = "Play";
  if (state.mode === "video") {
    el.videoEl.pause();
  }
  if (state.sampleRafId) {
    cancelAnimationFrame(state.sampleRafId);
    state.sampleRafId = null;
  }
  state.sampleLastTs = null;
}

function togglePlayback() {
  if (state.mode === "idle") return;
  if (state.isPlaying) {
    stopPlayback();
    return;
  }

  state.isPlaying = true;
  el.playPauseBtn.textContent = "Pause";

  if (state.mode === "sample") {
    if (state.currentTime >= state.duration - 0.01) {
      state.currentTime = 0;
    }
    state.sampleLastTs = performance.now();
    const tick = (now) => {
      if (!state.isPlaying || state.mode !== "sample") return;
      const dt = (now - state.sampleLastTs) / 1000;
      state.sampleLastTs = now;
      state.currentTime += dt * state.playbackRate;
      if (state.currentTime >= state.duration) {
        state.currentTime = 0;
      }
      renderFrame();
      timeline.setState({ currentTime: state.currentTime });
      state.sampleRafId = requestAnimationFrame(tick);
    };
    state.sampleRafId = requestAnimationFrame(tick);
  } else if (state.mode === "video") {
    if (el.videoEl.currentTime >= (el.videoEl.duration || 0) - 0.02) {
      el.videoEl.currentTime = 0;
    }
    el.videoEl.playbackRate = state.playbackRate;
    el.videoEl.play().catch(() => {});
  }
}

function seekTo(sec) {
  const clamped = Math.max(0, Math.min(state.duration || 0, sec));
  state.currentTime = clamped;
  if (state.mode === "video") {
    el.videoEl.currentTime = clamped;
  }
  renderFrame();
  timeline.setState({ currentTime: clamped });
}

function stepFrame(dir) {
  stopPlayback();
  const step = 1 / Math.max(15, state.captureFps);
  // When playing back a slow-mo video, video time moves faster per real frame
  const videoStep = state.mode === "video" ? step * state.slowMoFactor : step;
  seekTo(state.currentTime + dir * videoStep);
}

// Keep video element synced with overlay & timeline during native playback
el.videoEl.addEventListener("timeupdate", () => {
  if (state.mode !== "video") return;
  state.currentTime = el.videoEl.currentTime;
  renderFrame();
  timeline.setState({ currentTime: state.currentTime });
});

el.videoEl.addEventListener("seeked", () => {
  if (state.mode !== "video") return;
  state.currentTime = el.videoEl.currentTime;
  renderFrame();
  timeline.setState({ currentTime: state.currentTime });
});

el.videoEl.addEventListener("ended", () => {
  if (state.mode !== "video") return;
  stopPlayback();
});

/* ==========================================================================
   View Switching & Loading Flows
   ========================================================================== */

function enterAnalyzerView() {
  stopLiveMode();
  el.uploadView.hidden = true;
  el.liveView.hidden = true;
  el.analyzerView.hidden = false;
  requestAnimationFrame(() => {
    timeline.resize();
    syncUI();
  });
}

function returnToUploadView() {
  stopPlayback();
  stopLiveMode();
  if (state.abortController) {
    state.abortController.abort();
    state.abortController = null;
  }
  el.analysisOverlay.hidden = true;
  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
    state.objectUrl = null;
  }
  el.videoEl.removeAttribute("src");
  el.videoEl.load();
  state.mode = "idle";
  setAIStatus("idle", "AI Pose · On-device");
  el.analyzerView.hidden = true;
  el.liveView.hidden = true;
  el.uploadView.hidden = false;
}

function loadSampleJump() {
  stopPlayback();
  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
    state.objectUrl = null;
  }

  state.mode = "sample";
  state.clipName = "Studio Vertical Jump (Demo)";
  state.sourceType = "sample";
  state.slowMoFactor = 1;
  state.captureFps = SAMPLE_CONFIG.fps;
  el.slowmoSelect.value = "1";
  el.captureFpsInput.value = String(SAMPLE_CONFIG.fps);

  const analysis = buildSampleAnalysis();
  state.duration = analysis.duration;
  state.samples = analysis.smoothedSamples;
  state.groundY = analysis.groundY;
  state.thresholdNorm = analysis.thresholdNorm;
  state.jumps = analysis.jumps;
  state.activeJumpIdx = 0;
  state.takeoffSec = analysis.jumps[0].takeoffSec;
  state.landingSec = analysis.jumps[0].landingSec;
  state.currentTime = (state.takeoffSec + state.landingSec) / 2; // Open near apex!

  el.clipFilename.textContent = state.clipName;
  el.viewport.classList.add("is-sample");
  el.videoEl.hidden = true;
  el.sampleCanvas.hidden = false;
  el.reanalyzeBtn.textContent = "Replay Demo";
  el.jumpLabelInput.value = `Demo Jump`;
  updateSourceBadge();
  setAIStatus("ready", "Sample Demo · Synthetic");
  enterAnalyzerView();
}

function handleVideoFile(file) {
  if (!file || !file.type.startsWith("video/")) {
    showToast("Please select a valid video file (MP4, MOV, or WebM).");
    return;
  }

  stopPlayback();
  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
  }
  state.objectUrl = URL.createObjectURL(file);
  state.mode = "video";
  state.clipName = file.name;
  state.sourceType = "manual";
  state.samples = [];
  state.groundY = null;
  state.jumps = [];
  state.activeJumpIdx = 0;
  state.takeoffSec = null;
  state.landingSec = null;
  state.currentTime = 0;

  el.clipFilename.textContent = file.name;
  el.viewport.classList.remove("is-sample");
  el.sampleCanvas.hidden = true;
  el.videoEl.hidden = false;
  el.reanalyzeBtn.textContent = "Analyze with AI";
  el.jumpLabelInput.value = `Attempt #${state.history.length + 1}`;
  updateSourceBadge();

  el.videoEl.src = state.objectUrl;
  el.videoEl.load();
  const startLoadedVideo = () => {
    state.duration = el.videoEl.duration || 0;
    el.videoEl.currentTime = Math.min(0.05, state.duration * 0.05);
    enterAnalyzerView();
    runAIAnalysis();
  };
  el.videoEl.addEventListener(
    "loadedmetadata",
    () => {
      if (el.videoEl.readyState >= 2) {
        startLoadedVideo();
      } else {
        // iOS Safari may report metadata before first video frame is decoded
        const onReady = () => startLoadedVideo();
        el.videoEl.addEventListener("loadeddata", onReady, { once: true });
      }
    },
    { once: true }
  );
  el.videoEl.addEventListener(
    "error",
    () => {
      showToast("This video format could not be decoded by your browser.");
      returnToUploadView();
    },
    { once: true }
  );
}

async function runAIAnalysis() {
  if (state.mode === "sample") {
    seekTo(0);
    togglePlayback();
    return;
  }
  if (state.mode !== "video") return;

  stopPlayback();
  if (state.abortController) {
    state.abortController.abort();
  }
  state.abortController = new AbortController();

  el.analysisOverlay.hidden = false;
  el.analysisTitle.textContent = "Loading AI pose model…";
  el.analysisSub.textContent = "0%";
  el.analysisProgressFill.style.width = "0%";
  el.reanalyzeBtn.disabled = true;
  setAIStatus("loading", "Analyzing video…");

  try {
    const result = await analyzeVideoWithAI({
      video: el.videoEl,
      modelVariant: state.modelVariant,
      targetSampleFps: 60,
      abortSignal: state.abortController.signal,
      onStatus: (msg) => {
        el.analysisTitle.textContent = msg;
      },
      onProgress: (pct, cur, total) => {
        el.analysisProgressFill.style.width = `${pct}%`;
        el.analysisSub.textContent = `${pct}% · Frame ${cur} / ${total}`;
      },
    });

    state.samples = result.smoothedSamples;
    state.groundY = result.groundY;
    state.thresholdNorm = result.thresholdNorm;
    state.jumps = result.jumps;
    state.activeJumpIdx = 0;

    if (result.jumps.length > 0) {
      // Auto-select the highest jump by default
      let bestIdx = 0;
      for (let i = 1; i < result.jumps.length; i++) {
        if (result.jumps[i].peakNormElevation > result.jumps[bestIdx].peakNormElevation) {
          bestIdx = i;
        }
      }
      state.activeJumpIdx = bestIdx;
      const chosen = result.jumps[bestIdx];
      state.takeoffSec = chosen.takeoffSec;
      state.landingSec = chosen.landingSec;
      state.sourceType = "ai";
      seekTo((chosen.takeoffSec + chosen.landingSec) / 2);
      setAIStatus("ready", `AI Ready · ${result.delegate}`);
      showToast(
        result.jumps.length > 1
          ? `Detected ${result.jumps.length} jumps. Showing the highest attempt.`
          : "AI detected takeoff and landing automatically."
      );
    } else {
      state.sourceType = "manual";
      setAIStatus("ready", `AI Ready · ${result.delegate}`);
      showToast("No clear jump detected — scrub and press [ and ] to mark manually.");
    }
  } catch (err) {
    if (err.name === "AbortError") {
      setAIStatus("idle", "AI Pose · Canceled");
      showToast("AI analysis canceled.");
    } else {
      console.error("AI analysis failed:", err);
      state.sourceType = "manual";
      setAIStatus("fallback", "Manual Mode");
      showToast("AI model unavailable offline — use [ and ] keys to mark frames manually.");
    }
  } finally {
    el.analysisOverlay.hidden = true;
    el.reanalyzeBtn.disabled = false;
    state.abortController = null;
    updateSourceBadge();
    syncUI();
  }
}

/* ==========================================================================
   Session History Drawer
   ========================================================================== */

function renderHistory() {
  const list = state.history;
  el.historyCountBadge.textContent = String(list.length);
  el.statCount.textContent = String(list.length);

  if (list.length === 0) {
    el.statBest.textContent = "—";
    el.statAvg.textContent = "—";
    el.historyList.innerHTML = `<p class="history-empty">No jumps saved yet. Analyze a clip and click Save to Session Log.</p>`;
    return;
  }

  const isMetric = state.unit === "cm";
  const vals = list.map((item) => (isMetric ? item.heightCm : item.heightIn));
  const best = Math.max(...vals);
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  el.statBest.textContent = `${best.toFixed(1)} ${state.unit}`;
  el.statAvg.textContent = `${avg.toFixed(1)} ${state.unit}`;

  el.historyList.innerHTML = list
    .map((item) => {
      const h = isMetric
        ? `${item.heightCm.toFixed(1)} cm`
        : `${item.heightIn.toFixed(1)} in`;
      return `
        <div class="history-item">
          <div>
            <p class="history-item-title">${escapeHtml(item.label)}</p>
            <div class="history-item-meta">${item.airTimeSec.toFixed(3)}s · ${item.fps}fps · ${escapeHtml(item.source)}</div>
          </div>
          <div class="history-item-val">${h}</div>
          <button class="btn btn-ghost btn-icon" type="button" data-delete-id="${item.id}" aria-label="Delete attempt">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            </svg>
          </button>
        </div>
      `;
    })
    .join("");

  el.historyList.querySelectorAll("[data-delete-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.deleteId;
      state.history = state.history.filter((entry) => entry.id !== id);
      saveHistory();
      renderHistory();
    });
  });
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function openDrawer() {
  renderHistory();
  el.drawerBackdrop.classList.add("is-open");
  el.historyDrawer.classList.add("is-open");
  el.historyDrawer.setAttribute("aria-hidden", "false");
}

function closeDrawer() {
  el.drawerBackdrop.classList.remove("is-open");
  el.historyDrawer.classList.remove("is-open");
  el.historyDrawer.setAttribute("aria-hidden", "true");
}

function saveCurrentJump() {
  const metrics = computeJumpMetrics({
    takeoffSec: state.takeoffSec,
    landingSec: state.landingSec,
    slowMoFactor: state.slowMoFactor,
    captureFps: state.captureFps,
  });
  if (!metrics) return;

  const label =
    el.jumpLabelInput.value.trim() || `Attempt #${state.history.length + 1}`;
  const sourceLabel =
    state.sourceType === "ai"
      ? "AI"
      : state.sourceType === "adjusted"
      ? "AI+Adj"
      : state.sourceType === "sample"
      ? "Demo"
      : "Manual";

  state.history.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    label,
    clipName: state.clipName,
    heightCm: Number(metrics.heightCm.toFixed(2)),
    heightIn: Number(metrics.heightIn.toFixed(2)),
    airTimeSec: Number(metrics.airTimeSec.toFixed(4)),
    takeoffVelocityMs: Number(metrics.takeoffVelocityMs.toFixed(3)),
    fps: state.captureFps,
    slowMo: state.slowMoFactor,
    source: sourceLabel,
  });
  saveHistory();
  renderHistory();
  el.jumpLabelInput.value = `Attempt #${state.history.length + 1}`;
  showToast(`Saved "${label}" to session log.`);
}

function exportCsv() {
  if (state.history.length === 0) {
    showToast("Nothing to export yet.");
    return;
  }
  const header = "Timestamp,Label,Clip,Height_cm,Height_in,AirTime_s,TakeoffVelocity_ms,CaptureFPS,SlowMo,Source";
  const rows = state.history.map((r) =>
    [
      r.timestamp,
      `"${String(r.label).replaceAll('"', '""')}"`,
      `"${String(r.clipName).replaceAll('"', '""')}"`,
      r.heightCm,
      r.heightIn,
      r.airTimeSec,
      r.takeoffVelocityMs,
      r.fps,
      r.slowMo,
      r.source,
    ].join(",")
  );
  const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `apex-vertical-jumps-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Exported session CSV.");
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */

el.brandHomeBtn.addEventListener("click", returnToUploadView);
el.loadNewBtn.addEventListener("click", returnToUploadView);
el.browseVideoBtn.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" || ev.key === " ") {
    ev.preventDefault();
    el.videoFileInput.click();
  }
});
el.trySampleBtn.addEventListener("click", loadSampleJump);

el.videoFileInput.addEventListener("change", (ev) => {
  const file = ev.target.files?.[0];
  if (file) handleVideoFile(file);
  el.videoFileInput.value = "";
});

// Drag and drop
["dragenter", "dragover"].forEach((evt) => {
  el.dropzone.addEventListener(evt, (ev) => {
    ev.preventDefault();
    el.dropzone.classList.add("is-dragover");
  });
});
["dragleave", "drop"].forEach((evt) => {
  el.dropzone.addEventListener(evt, (ev) => {
    ev.preventDefault();
    el.dropzone.classList.remove("is-dragover");
  });
});
el.dropzone.addEventListener("drop", (ev) => {
  const file = ev.dataTransfer?.files?.[0];
  if (file) handleVideoFile(file);
});

// Unit switcher
const setUnit = (unit) => {
  state.unit = unit;
  el.unitInBtn.setAttribute("aria-pressed", String(unit === "in"));
  el.unitCmBtn.setAttribute("aria-pressed", String(unit === "cm"));
  if (el.heroExampleVal) {
    el.heroExampleVal.textContent = unit === "cm" ? "56.7 cm" : "22.3 in";
  }
  renderResults();
  renderJumpsPicker();
  renderHistory();
  renderLiveTelemetry();
};
el.unitInBtn.addEventListener("click", () => setUnit("in"));
el.unitCmBtn.addEventListener("click", () => setUnit("cm"));

// Analyzer controls
el.toggleSkeletonBtn.addEventListener("click", () => {
  state.showSkeleton = !state.showSkeleton;
  el.toggleSkeletonBtn.setAttribute("aria-pressed", String(state.showSkeleton));
  renderFrame();
});
el.reanalyzeBtn.addEventListener("click", runAIAnalysis);
el.cancelAnalysisBtn.addEventListener("click", () => {
  state.abortController?.abort();
});

// Transport
el.playPauseBtn.addEventListener("click", togglePlayback);
el.prevFrameBtn.addEventListener("click", () => stepFrame(-1));
el.nextFrameBtn.addEventListener("click", () => stepFrame(1));
el.playbackRateSelect.addEventListener("change", () => {
  state.playbackRate = Number(el.playbackRateSelect.value) || 0.25;
  el.videoEl.playbackRate = state.playbackRate;
});

const markTakeoffAtCurrent = () => {
  stopPlayback();
  state.takeoffSec = state.currentTime;
  if (state.landingSec !== null && state.landingSec <= state.takeoffSec) {
    state.landingSec = null;
  }
  state.sourceType = state.samples.length > 0 && state.mode === "video" ? "adjusted" : state.mode === "sample" ? "sample" : "manual";
  updateSourceBadge();
  syncUI();
  showToast(`Takeoff marked at ${state.currentTime.toFixed(3)} s`);
};

const markLandingAtCurrent = () => {
  stopPlayback();
  state.landingSec = state.currentTime;
  if (state.takeoffSec !== null && state.takeoffSec >= state.landingSec) {
    state.takeoffSec = null;
  }
  state.sourceType = state.samples.length > 0 && state.mode === "video" ? "adjusted" : state.mode === "sample" ? "sample" : "manual";
  updateSourceBadge();
  syncUI();
  showToast(`Landing marked at ${state.currentTime.toFixed(3)} s`);
};

el.setTakeoffBtn.addEventListener("click", markTakeoffAtCurrent);
el.setLandingBtn.addEventListener("click", markLandingAtCurrent);

// Settings
el.slowmoSelect.addEventListener("change", () => {
  const ratio = Number(el.slowmoSelect.value) || 1;
  state.slowMoFactor = ratio;
  // Offer sensible matching FPS preset
  if (ratio === 1) state.captureFps = 30;
  else if (ratio === 2) state.captureFps = 60;
  else if (ratio === 4) state.captureFps = 120;
  else if (ratio === 8) state.captureFps = 240;
  el.captureFpsInput.value = String(state.captureFps);
  syncUI();
});

el.captureFpsInput.addEventListener("input", () => {
  const v = Number(el.captureFpsInput.value);
  if (Number.isFinite(v) && v >= 15 && v <= 480) {
    state.captureFps = v;
    syncUI();
  }
});

el.modelVariantSelect.addEventListener("change", () => {
  state.modelVariant = el.modelVariantSelect.value === "full" ? "full" : "lite";
});

// Save & Copy
el.saveJumpBtn.addEventListener("click", saveCurrentJump);
el.copySummaryBtn.addEventListener("click", async () => {
  const m = computeJumpMetrics({
    takeoffSec: state.takeoffSec,
    landingSec: state.landingSec,
    slowMoFactor: state.slowMoFactor,
    captureFps: state.captureFps,
  });
  if (!m) return;
  const text = `Vertical Jump: ${m.heightIn.toFixed(1)} in (${m.heightCm.toFixed(1)} cm) | Air Time: ${m.airTimeSec.toFixed(3)} s | Takeoff Velocity: ${m.takeoffVelocityMs.toFixed(2)} m/s (${m.captureFps} fps)`;
  try {
    await navigator.clipboard.writeText(text);
    showToast("Summary copied to clipboard.");
  } catch {
    showToast(text);
  }
});

// History drawer
el.openHistoryBtn.addEventListener("click", openDrawer);
el.closeHistoryBtn.addEventListener("click", closeDrawer);
el.drawerBackdrop.addEventListener("click", closeDrawer);
el.clearHistoryBtn.addEventListener("click", () => {
  if (state.history.length === 0) return;
  state.history = [];
  saveHistory();
  renderHistory();
  showToast("Session log cleared.");
});
el.exportCsvBtn.addEventListener("click", exportCsv);

// Keyboard shortcuts inside analyzer
window.addEventListener("keydown", (ev) => {
  if (state.mode === "idle") return;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

  if (ev.key === "Escape") {
    closeDrawer();
  } else if (state.mode === "live") {
    return;
  } else if (ev.code === "Space") {
    ev.preventDefault();
    togglePlayback();
  } else if (ev.key === "ArrowLeft") {
    ev.preventDefault();
    stepFrame(-1);
  } else if (ev.key === "ArrowRight") {
    ev.preventDefault();
    stepFrame(1);
  } else if (ev.key === "[") {
    markTakeoffAtCurrent();
  } else if (ev.key === "]") {
    markLandingAtCurrent();
  }
});

window.addEventListener("resize", () => {
  if (state.mode === "live") {
    liveSparkline.resize();
  } else if (state.mode !== "idle") {
    renderFrame();
  }
});

window.addEventListener("pagehide", () => {
  stopLiveMode();
});

/* ==========================================================================
   Live Camera Mode Controller & Instant Readout
   ========================================================================== */

const liveState = {
  autoSave: true,
  soundEnabled: false,
  showSkeleton: true,
  modelVariant: "lite",
  jumps: [], // { metrics, timestamp, label }
  latestMetrics: null,
  recordedFile: null,
  bannerTimer: null,
};

const liveSparkline = new LiveSparkline(el.liveSparklineCanvas);

function formatRecDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function renderLiveTelemetry() {
  const isMetric = state.unit === "cm";
  const m = liveState.latestMetrics;
  el.liveHeightUnit.textContent = state.unit;
  el.liveBannerUnit.textContent = state.unit;

  if (m) {
    const valStr = isMetric ? m.heightCm.toFixed(1) : m.heightIn.toFixed(1);
    const marginStr = isMetric
      ? `±${m.marginCm.toFixed(1)} cm`
      : `±${m.marginIn.toFixed(1)} in`;
    el.liveHeightVal.textContent = valStr;
    el.liveMarginPill.textContent = marginStr;
    el.liveHeightAlt.textContent = isMetric
      ? `${m.heightIn.toFixed(1)} in · ${m.heightM.toFixed(3)} m`
      : `${m.heightCm.toFixed(1)} cm · ${m.heightM.toFixed(3)} m`;
    el.liveAirtimeVal.textContent = `${m.airTimeSec.toFixed(3)} s`;
    el.liveVelocityVal.textContent = isMetric
      ? `${m.takeoffVelocityMs.toFixed(2)} m/s`
      : `${m.takeoffVelocityMph.toFixed(1)} mph`;
    el.liveApexVal.textContent = `${m.apexTimeSec.toFixed(3)} s`;

    el.liveBannerVal.textContent = valStr;
    el.liveBannerMeta.textContent = `${m.airTimeSec.toFixed(3)} s · ${
      isMetric ? `${m.heightIn.toFixed(1)} in` : `${m.heightCm.toFixed(1)} cm`
    } · ${marginStr}`;
  } else {
    el.liveHeightVal.textContent = "—";
    el.liveMarginPill.textContent = "—";
    el.liveHeightAlt.textContent = "Stand still to calibrate, then jump";
    el.liveAirtimeVal.textContent = "—";
    el.liveVelocityVal.textContent = "—";
    el.liveApexVal.textContent = "—";
  }

  // Live session stats
  const list = liveState.jumps;
  el.liveCountVal.textContent = String(list.length);
  if (list.length > 0) {
    const vals = list.map((item) =>
      isMetric ? item.metrics.heightCm : item.metrics.heightIn
    );
    const best = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    el.liveBestVal.textContent = `${best.toFixed(1)} ${state.unit}`;
    el.liveAvgVal.textContent = `${avg.toFixed(1)} ${state.unit}`;

    el.liveRecentList.innerHTML = list
      .slice(0, 8)
      .map((item) => {
        const h = isMetric
          ? `${item.metrics.heightCm.toFixed(1)} cm`
          : `${item.metrics.heightIn.toFixed(1)} in`;
        return `<div class="live-recent-item">
          <div>
            <div style="font-size: 13px; font-weight: 600;">${escapeHtml(item.label)}</div>
            <div class="live-recent-meta">${item.metrics.airTimeSec.toFixed(3)}s · ${item.metrics.captureFps} fps</div>
          </div>
          <div class="live-recent-val">${h}</div>
        </div>`;
      })
      .join("");
  } else {
    el.liveBestVal.textContent = "—";
    el.liveAvgVal.textContent = "—";
    el.liveRecentList.innerHTML = `<p class="live-recent-empty">Your completed jumps will appear here automatically.</p>`;
  }
}

function flashLiveBanner(metrics) {
  liveState.latestMetrics = metrics;
  renderLiveTelemetry();
  el.liveResultBanner.hidden = false;
  // Re-trigger CSS pop animation on consecutive jumps
  el.liveResultBanner.style.animation = "none";
  void el.liveResultBanner.offsetWidth;
  el.liveResultBanner.style.animation = "";

  clearTimeout(liveState.bannerTimer);
  liveState.bannerTimer = setTimeout(() => {
    // Keep readout visible subtly in side panel; hide floating overlay after 7s
    el.liveResultBanner.hidden = true;
  }, 7000);
}

const liveController = new LiveCameraController({
  video: el.liveVideo,
  overlay: el.liveOverlay,
  sparkline: liveSparkline,
  onStatusText: (txt) => {
    el.liveStatusBadge.textContent = txt;
    el.liveStatusBadge.dataset.source = "ai";
  },
  onStateChange: (snap) => {
    el.liveFpsChip.textContent = `${snap.measuredFps} fps`;

    if (snap.isRecording) {
      el.liveRecPill.hidden = false;
      el.liveRecTimer.textContent = `REC ${formatRecDuration(snap.recordElapsedSec)}`;
    } else {
      el.liveRecPill.hidden = true;
    }

    if (snap.state === "searching") {
      el.livePhaseBadge.dataset.phase = "grounded";
      el.livePhaseBadge.textContent = "Step Back";
      el.liveCalibBar.hidden = true;
      el.liveHintText.textContent = "Step back so head to shoes fit in frame";
    } else if (snap.state === "calibrating") {
      const pct = Math.round((snap.calibProgress || 0) * 100);
      el.livePhaseBadge.dataset.phase = "calibrating";
      el.livePhaseBadge.textContent = `Calibrating ${pct}%`;
      el.liveCalibBar.hidden = false;
      el.liveCalibText.textContent = `Hold still — calibrating floor (${pct}%)`;
      el.liveCalibFill.style.width = `${pct}%`;
      el.liveHintText.textContent = "Hold steady for 1 second to lock floor level";
    } else if (snap.state === "ready") {
      el.livePhaseBadge.dataset.phase = "ready";
      el.livePhaseBadge.textContent = "Ready · Jump";
      el.liveCalibBar.hidden = true;
      el.liveHintText.textContent = "Locked on floor — jump whenever ready";
    } else if (snap.state === "airborne") {
      el.livePhaseBadge.dataset.phase = "airborne";
      el.livePhaseBadge.textContent = `Airborne · ${snap.liveAirTimeSec.toFixed(2)}s`;
      el.liveCalibBar.hidden = true;
      el.liveHintText.textContent = "In flight…";
    }
  },
  onJumpComplete: (jump) => {
    const metrics = computeJumpMetrics({
      takeoffSec: jump.takeoffSec,
      landingSec: jump.landingSec,
      slowMoFactor: 1,
      captureFps: jump.measuredFps,
    });
    if (!metrics) return;

    const label = `Live #${liveState.jumps.length + 1}`;
    liveState.jumps.unshift({
      metrics,
      label,
      timestamp: new Date().toISOString(),
    });
    flashLiveBanner(metrics);

    if (liveState.autoSave) {
      state.history.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        label,
        clipName: "Live Camera",
        heightCm: Number(metrics.heightCm.toFixed(2)),
        heightIn: Number(metrics.heightIn.toFixed(2)),
        airTimeSec: Number(metrics.airTimeSec.toFixed(4)),
        takeoffVelocityMs: Number(metrics.takeoffVelocityMs.toFixed(3)),
        fps: jump.measuredFps,
        slowMo: 1,
        source: "Live",
      });
      saveHistory();
      renderHistory();
    }

    const displayH =
      state.unit === "cm"
        ? `${metrics.heightCm.toFixed(1)} cm`
        : `${metrics.heightIn.toFixed(1)} in`;
    showToast(`Jump detected: ${displayH} (${metrics.airTimeSec.toFixed(3)} s)`);
  },
  onRecordingChange: ({ isRecording, elapsedSec, hasClip, file }) => {
    el.liveRecordBtn.classList.toggle("is-recording", isRecording);
    el.liveRecordLabel.textContent = isRecording
      ? "Stop Recording"
      : "Start Recording";
    el.liveRecPill.hidden = !isRecording;
    if (!isRecording && hasClip && file) {
      liveState.recordedFile = file;
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      el.liveClipBar.hidden = false;
      el.liveClipInfo.textContent = `Clip saved · ${formatRecDuration(elapsedSec)} (${mb} MB)`;
      showToast("Recording stopped — refine frame-by-frame or download.");
    }
  },
  onError: (msg) => {
    el.liveErrorOverlay.hidden = false;
    el.liveErrorMsg.textContent = msg;
    el.liveStatusBadge.textContent = "Camera unavailable";
    el.liveStatusBadge.dataset.source = "manual";
    setAIStatus("fallback", "Camera Off");
  },
});

function stopLiveMode() {
  clearTimeout(liveState.bannerTimer);
  liveController.stop();
  el.liveRecordBtn.classList.remove("is-recording");
  el.liveRecordLabel.textContent = "Start Recording";
  el.liveRecPill.hidden = true;
  el.liveCalibBar.hidden = true;
}

async function openLiveMode() {
  stopPlayback();
  if (state.abortController) {
    state.abortController.abort();
    state.abortController = null;
  }
  state.mode = "live";
  el.uploadView.hidden = true;
  el.analyzerView.hidden = true;
  el.liveView.hidden = false;
  el.liveErrorOverlay.hidden = true;
  el.liveResultBanner.hidden = true;
  el.liveClipBar.hidden = !liveState.recordedFile;
  setAIStatus("loading", "Starting Live AI…");
  renderLiveTelemetry();

  requestAnimationFrame(() => {
    liveSparkline.resize();
  });

  const ok = await liveController.start({ modelVariant: liveState.modelVariant });
  if (ok && state.mode === "live") {
    setAIStatus("ready", "Live AI Active");
  }
}

el.openLiveBtn.addEventListener("click", openLiveMode);
el.liveExitBtn.addEventListener("click", returnToUploadView);
el.liveFallbackUploadBtn.addEventListener("click", () => {
  returnToUploadView();
  el.videoFileInput.click();
});
el.liveRetryBtn.addEventListener("click", openLiveMode);
el.liveOpenHistoryBtn.addEventListener("click", openDrawer);

el.liveToggleSkeletonBtn.addEventListener("click", () => {
  liveState.showSkeleton = !liveState.showSkeleton;
  liveController.showSkeleton = liveState.showSkeleton;
  el.liveToggleSkeletonBtn.setAttribute("aria-pressed", String(liveState.showSkeleton));
});

el.liveFlipBtn.addEventListener("click", () => {
  liveController.flipCamera();
});

el.liveRecalibrateBtn.addEventListener("click", () => {
  liveController.recalibrate();
  el.liveResultBanner.hidden = true;
  showToast("Recalibrating floor — hold still for 1 second.");
});

el.liveSoundBtn.addEventListener("click", () => {
  liveState.soundEnabled = !liveState.soundEnabled;
  liveController.soundEnabled = liveState.soundEnabled;
  el.liveSoundBtn.setAttribute("aria-pressed", String(liveState.soundEnabled));
  el.liveSoundBtn.textContent = liveState.soundEnabled ? "Sound: On" : "Sound: Off";
  if (liveState.soundEnabled) liveController.unlockAudio();
});

el.liveAutosaveBtn.addEventListener("click", () => {
  liveState.autoSave = !liveState.autoSave;
  el.liveAutosaveBtn.setAttribute("aria-pressed", String(liveState.autoSave));
  el.liveAutosaveBtn.textContent = liveState.autoSave ? "Auto-Save: On" : "Auto-Save: Off";
});

el.liveRecordBtn.addEventListener("click", () => {
  if (liveController.isRecording) {
    liveController.stopRecording();
  } else {
    el.liveClipBar.hidden = true;
    liveController.startRecording();
  }
});

el.liveModelSelect.addEventListener("change", () => {
  liveState.modelVariant = el.liveModelSelect.value === "full" ? "full" : "lite";
  if (state.mode === "live") {
    openLiveMode();
  }
});

el.liveAnalyzeClipBtn.addEventListener("click", () => {
  if (!liveState.recordedFile) return;
  const file = liveState.recordedFile;
  stopLiveMode();
  el.liveView.hidden = true;
  handleVideoFile(file);
});

el.liveDownloadClipBtn.addEventListener("click", () => {
  if (!liveState.recordedFile) return;
  const url = URL.createObjectURL(liveState.recordedFile);
  const a = document.createElement("a");
  a.href = url;
  a.download = liveState.recordedFile.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// iOS Safari "Add to Home Screen" hint (hidden when already installed or dismissed)
function initIOSInstallPrompt() {
  if (!el.iosInstallBanner || !el.iosInstallDismiss) return;
  const ua = navigator.userAgent || "";
  const isIOS = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  let dismissed = false;
  try {
    dismissed = localStorage.getItem("apex_ios_install_dismissed") === "1";
  } catch {
    dismissed = false;
  }

  if (isIOS && !isStandalone && !dismissed) {
    el.iosInstallBanner.hidden = false;
  }

  el.iosInstallDismiss.addEventListener("click", () => {
    el.iosInstallBanner.hidden = true;
    try {
      localStorage.setItem("apex_ios_install_dismissed", "1");
    } catch {
      // Ignore storage errors
    }
  });
}

// Register offline-capable PWA service worker on http(s) origins
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.protocol === "http:")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

// Init
renderHistory();
initIOSInstallPrompt();
