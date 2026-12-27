/**
 * Interactive Foot Elevation Timeline Chart
 * Renders normalized foot elevation over time with draggable Takeoff/Landing
 * handles and smooth pointer playhead scrubbing.
 */

export class ElevationTimeline {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onSeek = callbacks.onSeek || (() => {});
    this.onTakeoffChange = callbacks.onTakeoffChange || (() => {});
    this.onLandingChange = callbacks.onLandingChange || (() => {});

    this.state = {
      duration: 1,
      samples: [],
      thresholdNorm: 0.045,
      currentTime: 0,
      takeoffSec: null,
      landingSec: null,
    };

    this.padding = { top: 24, right: 16, bottom: 26, left: 16 };
    this.dragging = null; // 'takeoff' | 'landing' | 'playhead'
    this.width = 600;
    this.height = 150;

    this._bindEvents();
    this.resize();
  }

  _bindEvents() {
    this._onResize = () => {
      this.resize();
      this.render();
    };
    window.addEventListener("resize", this._onResize);

    if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
      this._ro = new ResizeObserver(this._onResize);
      this._ro.observe(this.canvas.parentElement);
    }

    const getPointer = (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ev.clientX - rect.left,
        y: ev.clientY - rect.top,
      };
    };

    this.canvas.addEventListener("pointerdown", (ev) => {
      if (this.state.duration <= 0) return;
      const { x } = getPointer(ev);
      const t = this.xToTime(x);
      const handleHitPx = ev.pointerType === "touch" ? 24 : 14;

      const toX =
        this.state.takeoffSec !== null ? this.timeToX(this.state.takeoffSec) : -999;
      const ldX =
        this.state.landingSec !== null ? this.timeToX(this.state.landingSec) : -999;

      const distTo = Math.abs(x - toX);
      const distLd = Math.abs(x - ldX);

      if (distTo <= handleHitPx && distTo <= distLd) {
        this.dragging = "takeoff";
      } else if (distLd <= handleHitPx) {
        this.dragging = "landing";
      } else {
        this.dragging = "playhead";
        this.onSeek(t);
      }

      this.canvas.setPointerCapture(ev.pointerId);
      this._applyDrag(t);
    });

    this.canvas.addEventListener("pointermove", (ev) => {
      const { x } = getPointer(ev);
      if (!this.dragging) {
        // Hover cursor hint
        const toX =
          this.state.takeoffSec !== null ? this.timeToX(this.state.takeoffSec) : -999;
        const ldX =
          this.state.landingSec !== null ? this.timeToX(this.state.landingSec) : -999;
        const nearHandle = Math.abs(x - toX) <= 12 || Math.abs(x - ldX) <= 12;
        this.canvas.style.cursor = nearHandle ? "ew-resize" : "crosshair";
        return;
      }
      this._applyDrag(this.xToTime(x));
    });

    const endDrag = (ev) => {
      if (!this.dragging) return;
      this.dragging = null;
      if (this.canvas.hasPointerCapture(ev.pointerId)) {
        this.canvas.releasePointerCapture(ev.pointerId);
      }
    };

    this.canvas.addEventListener("pointerup", endDrag);
    this.canvas.addEventListener("pointercancel", endDrag);
  }

  _applyDrag(rawT) {
    const dur = this.state.duration || 1;
    const t = Math.max(0, Math.min(dur, rawT));
    if (this.dragging === "takeoff") {
      const maxT =
        this.state.landingSec !== null ? this.state.landingSec - 0.015 : dur;
      const next = Math.max(0, Math.min(maxT, t));
      this.onTakeoffChange(next);
      this.onSeek(next);
    } else if (this.dragging === "landing") {
      const minT =
        this.state.takeoffSec !== null ? this.state.takeoffSec + 0.015 : 0;
      const next = Math.max(minT, Math.min(dur, t));
      this.onLandingChange(next);
      this.onSeek(next);
    } else if (this.dragging === "playhead") {
      this.onSeek(t);
    }
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(200, Math.floor(rect.width));
    this.height = Math.max(100, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setState(partial) {
    Object.assign(this.state, partial);
    this.render();
  }

  get plotRect() {
    return {
      x: this.padding.left,
      y: this.padding.top,
      w: Math.max(10, this.width - this.padding.left - this.padding.right),
      h: Math.max(10, this.height - this.padding.top - this.padding.bottom),
    };
  }

  timeToX(t) {
    const { x, w } = this.plotRect;
    const dur = Math.max(0.001, this.state.duration);
    return x + Math.max(0, Math.min(1, t / dur)) * w;
  }

  xToTime(px) {
    const { x, w } = this.plotRect;
    const dur = Math.max(0.001, this.state.duration);
    return Math.max(0, Math.min(1, (px - x) / w)) * dur;
  }

  render() {
    const ctx = this.ctx;
    const { width, height } = this;
    const { x, y, w, h } = this.plotRect;
    const { duration, samples, thresholdNorm, currentTime, takeoffSec, landingSec } =
      this.state;

    ctx.clearRect(0, 0, width, height);

    // Subtle background
    ctx.fillStyle = "#faf9f6";
    ctx.fillRect(0, 0, width, height);

    // Determine vertical scale from data
    let maxVal = 0.28;
    for (const s of samples) {
      if (Number.isFinite(s.normElevation) && s.normElevation > maxVal) {
        maxVal = s.normElevation;
      }
    }
    maxVal = maxVal * 1.24;
    const minVal = -0.06;
    const valRange = maxVal - minVal;

    const valToY = (v) => {
      const clamped = Math.max(minVal, Math.min(maxVal, v));
      return y + h - ((clamped - minVal) / valRange) * h;
    };

    const zeroY = valToY(0);

    // 1. Subtle horizontal reference guides
    ctx.strokeStyle = "rgba(20, 21, 23, 0.06)";
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.5, 0.75, 1]) {
      const gy = y + h * (1 - frac);
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }

    // Ground baseline
    ctx.strokeStyle = "rgba(20, 21, 23, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, zeroY);
    ctx.lineTo(x + w, zeroY);
    ctx.stroke();

    // Detection threshold dashed line (only when AI/sample samples exist)
    if (samples.length > 0 && Number.isFinite(thresholdNorm)) {
      const ty = valToY(thresholdNorm);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(27, 107, 122, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, ty);
      ctx.lineTo(x + w, ty);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Shaded airborne flight interval between Takeoff and Landing
    if (takeoffSec !== null && landingSec !== null && landingSec > takeoffSec) {
      const tx = this.timeToX(takeoffSec);
      const lx = this.timeToX(landingSec);
      ctx.fillStyle = "rgba(217, 72, 31, 0.11)";
      ctx.fillRect(tx, y, lx - tx, h);
    }

    // 3. Elevation curve
    if (samples.length > 1) {
      ctx.save();
      ctx.beginPath();
      let started = false;
      let firstX = 0;
      let lastX = 0;
      for (const s of samples) {
        if (!Number.isFinite(s.normElevation)) continue;
        const px = this.timeToX(s.t);
        const py = valToY(s.normElevation);
        if (!started) {
          ctx.moveTo(px, py);
          firstX = px;
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        lastX = px;
      }

      if (started) {
        ctx.strokeStyle = "#141517";
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();

        // Soft fill under curve down to ground line
        ctx.lineTo(lastX, zeroY);
        ctx.lineTo(firstX, zeroY);
        ctx.closePath();
        ctx.fillStyle = "rgba(20, 21, 23, 0.055)";
        ctx.fill();
      }
      ctx.restore();
    } else {
      // Clean message when in pure manual scrub mode
      ctx.fillStyle = "#787e8c";
      ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(
        "Click Analyze with AI to trace foot elevation, or scrub & press [ / ] to mark manually.",
        x + w / 2,
        y + h / 2 + 4
      );
    }

    // 4. Time axis ticks
    ctx.fillStyle = "#787e8c";
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    const tickCount = Math.min(8, Math.max(3, Math.floor(w / 95)));
    for (let i = 0; i <= tickCount; i++) {
      const t = (duration * i) / tickCount;
      const px = this.timeToX(t);
      if (i === 0) ctx.textAlign = "left";
      else if (i === tickCount) ctx.textAlign = "right";
      else ctx.textAlign = "center";
      ctx.fillText(`${t.toFixed(2)}s`, px, height - 8);
    }

    // 5. Draggable Takeoff & Landing handles
    const drawHandle = (sec, color, tag) => {
      if (sec === null || !Number.isFinite(sec)) return;
      const hx = this.timeToX(sec);

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hx, y);
      ctx.lineTo(hx, y + h);
      ctx.stroke();

      // Top grip tab
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(hx - 11, y - 14, 22, 16, 4);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(tag, hx, y - 2.5);

      // Bottom dot handle
      ctx.beginPath();
      ctx.arc(hx, y + h, 5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();
    };

    drawHandle(takeoffSec, "#d9481f", "TO");
    drawHandle(landingSec, "#1b6b7a", "LD");

    // Flight duration chip in clear top header band between TO and LD
    if (takeoffSec !== null && landingSec !== null && landingSec > takeoffSec) {
      const tx = this.timeToX(takeoffSec);
      const lx = this.timeToX(landingSec);
      if (lx - tx > 78) {
        const midX = (tx + lx) / 2;
        const dtLabel = `${(landingSec - takeoffSec).toFixed(3)}s`;
        ctx.save();
        ctx.font = '600 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(dtLabel).width + 12;
        ctx.fillStyle = "rgba(217, 72, 31, 0.12)";
        ctx.beginPath();
        ctx.roundRect(midX - tw / 2, y - 16, tw, 16, 4);
        ctx.fill();
        ctx.fillStyle = "#b83814";
        ctx.textAlign = "center";
        ctx.fillText(dtLabel, midX, y - 4.5);
        ctx.restore();
      }
    }

    // 6. Current playhead line
    const phX = this.timeToX(currentTime);
    ctx.save();
    ctx.strokeStyle = "rgba(20, 21, 23, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(phX, y);
    ctx.lineTo(phX, y + h);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(phX, y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = "#141517";
    ctx.fill();
    ctx.restore();
  }
}
