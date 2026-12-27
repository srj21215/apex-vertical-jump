# APEX — Vertical Jump Lab

Measure vertical jump height from an **uploaded video** or **live camera feed** using on-device AI pose estimation (**MediaPipe Pose Landmarker**) and airtime projectile physics.

Everything runs **100% locally in your browser** — videos never leave your device.

## Live App (iPhone & Desktop)

Once **GitHub Pages** is enabled on `main` (`/`), the app is live at:

**`https://srj21215.github.io/apex-vertical-jump/`**

### Install on iPhone (Full-Screen App)
1. Open the HTTPS link above in **Safari** on your iPhone.
2. Tap **Share** (square with upward arrow) → **Add to Home Screen** → **Add**.
3. Launch **APEX Jump** from your home screen.

## Features

- **Live Camera Mode**: Real-time MediaPipe `VIDEO` tracking with automatic floor calibration, frame-rate-independent airtime timing, instant gym-readable height banner on landing, front/back camera flip, optional Web Audio chimes, scrolling 4-second elevation sparkline, and simultaneous clip recording (`MediaRecorder`).
- **Video Upload Analyzer**: Supports MP4, MOV, and WebM (including 60–240 fps slow-motion ratio conversion), sub-frame takeoff/landing interpolation, multi-jump detection, pixel-aligned skeleton overlay, interactive draggable timeline handles, and frame-by-frame stepping (`←` / `→`, `Space`, `[` / `]`).
- **Airtime Physics Engine**: Calculates vertical jump height via $h = \frac{1}{8} g t^2$, takeoff velocity $v_0 = \frac{1}{2} g t$, apex time $t / 2$, `±1 frame` error margins, and sensitivity tables using $g = 9.80665\text{ m/s}^2$.
- **Session Log**: Auto-saves live jumps and manual attempts in `localStorage` with Best/Average stats and CSV export.
- **PWA Offline Ready**: Includes PNG app icons, `manifest.json`, and an offline-capable service worker (`sw.js`).
- **Native iOS Option**: Capacitor wrapper config and Xcode setup instructions are included in [`ios-capacitor/IOS_SETUP.md`](./ios-capacitor/IOS_SETUP.md).

## Running Locally

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.
