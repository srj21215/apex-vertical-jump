# Using APEX — Vertical Jump Lab on iOS

You have two ways to run **APEX** as an app on your iPhone or iPad:

---

## Option 1: Install Instantly as an iPhone App (PWA — Recommended, No Mac Needed)

APEX is fully configured as an iOS **Progressive Web App** with a `180×180` Apple Touch icon, full-screen standalone mode, Dynamic Island / notch safe-area padding, inline video playback, touch-friendly drag handles, and an offline service worker.

1. **Host the `apex-jump/` folder over HTTPS** (free):
   - Fastest: unzip `ios-capacitor-bundle.zip` and drag the **`apex-jump`** folder onto **https://app.netlify.com/drop** to get a live `https://` URL in seconds.
   - Or push `apex-jump/` to GitHub and enable **Settings → Pages**.
2. **Open that `https://` URL in Safari on your iPhone** (must be Safari to install to Home Screen).
3. Tap the **Share** button (square with upward arrow) → **Add to Home Screen** → **Add**.
4. Launch **APEX Jump** from your home screen. It opens full-screen without browser bars, caches the app shell for offline gym use, and picks videos straight from your **Photo Library** or **Files**.

---

## Option 2: Build a Native iOS App in Xcode (Capacitor — Mac Required)

Use this path if you want a native `.ipa` binary for TestFlight or the Apple App Store.

### Prerequisites
- A Mac with **Xcode 15+** installed (from the Mac App Store)
- **Node.js 20+** and **CocoaPods** (`brew install cocoapods`)
- An Apple ID (free works for installing onto your own iPhone for 7 days; paid Apple Developer account required for TestFlight / App Store)

### Build Steps
Keep `apex-jump/` and `ios-capacitor/` side by side in the same parent folder, then run:

```bash
cd ios-capacitor
npm install
npx cap add ios
npx cap sync ios
npx cap open ios
```

### Inside Xcode (One-Time Setup)
1. **App Icon**: Drag `../assets/icons/icon-1024.png` into `App → Assets.xcassets → AppIcon`.
2. **Photo Library / Camera Permissions**: Open `ios/App/App/Info.plist` and add:
   ```xml
   <key>NSPhotoLibraryUsageDescription</key>
   <string>APEX needs access to your photo library to analyze vertical jump videos.</string>
   <key>NSCameraUsageDescription</key>
   <string>APEX uses the camera to record jumps for vertical jump height analysis.</string>
   ```
3. **Signing**: Select the **App** target → **Signing & Capabilities** → pick your Apple ID **Team**.
4. Plug in your iPhone, select it as the run destination, and press **Run (⌘R)**.

Whenever you edit files in `../`, run `npx cap sync ios` to copy the updates into the native iOS project.
