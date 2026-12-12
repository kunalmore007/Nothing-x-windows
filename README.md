# Nothing X for Windows

A minimal, lightweight dark-mode desktop companion app for **Nothing** and **CMF** audio devices on Windows—built for smooth translucent visuals, an independent system tray flyout, native Windows Bluetooth RFCOMM control, and low RAM usage.

---

## Download for Windows

**[Download Latest Windows Installer (.exe / .msi)](https://github.com/kunalmore007/Nothing-x-windows/releases/latest)**

### Quick Install
1. Download the `.exe` (NSIS) or `.msi` installer from the **Releases** page above.
2. Run the installer and launch **Nothing X**.
3. Connect your Nothing or CMF earbuds in Windows **Settings → Bluetooth & devices**—Nothing X automatically detects your active device and links native Bluetooth RFCOMM controls.

---

## Key Features

- **Minimal Glossy Dark UI**: Smooth translucent dark surfaces with subtle accent lighting.
- **Low-RAM Lite Mode**: Toggle **Device & System → Low-RAM Lite** to disable blur compositing and ambient lighting on integrated GPUs.
- **Independent Windows System Tray Flyout**: Close or minimize the main window to keep Nothing X running quietly in the background. Click the system tray icon anytime for instant battery readouts, ANC controls, EQ presets, Low Latency, In-Ear Detection, Bass Boost, and Find My Buds.
- **Native Windows Integration**: Real **Start with Windows** registry support (launches silently in the tray on sign-in) and configurable **Close Window to System Tray** behavior.
- **Real Bluetooth RFCOMM Hardware Controls**:
  - Live Left, Right, and Case battery telemetry (with Windows Bluetooth battery fallback)
  - Active Noise Cancellation (High / Mid / Low / Adaptive), Transparency, Off, and Personalized ANC
  - 3-Band Equalizer (Balanced, More Bass, More Treble, Voice, Custom) with live SVG curve, Ultra Bass Enhance (Levels 1–5), Spatial Audio, Personal Sound Profile, and local audio curve auditioning
  - Left/Right earbud pinch remapping and CMF Smart Dial controls
  - In-Ear Detection, Low Latency Mode, and Find My Buds locator chirp
- **Zero-Account Local Control**: Communicates directly with paired Nothing/CMF hardware over native Windows Winsock2 Bluetooth RFCOMM—no cloud account required.

## Supported Devices

- Nothing Ear (2024)
- Nothing Ear (a)
- Nothing Ear (2)
- Nothing Headphone (1)
- CMF Buds Pro 2
- CMF Buds 2

---

## How to Publish a New Windows Release

This repository includes an automated GitHub Actions workflow (`.github/workflows/release-windows.yml`) that builds native Windows `.exe` and `.msi` installers (powered by Tauri v2 + Windows WebView2) and attaches them to a GitHub Release automatically.

1. Push your latest commits to `main`:
   ```powershell
   git add .
   git commit -m "Release v1.3.3"
   git push origin main
   ```
2. Trigger a release either by:
   - Opening the **Actions** tab on GitHub → **Build & Release Windows App** → **Run workflow**, **or**
   - Pushing a version tag:
     ```powershell
     git tag v1.3.3
     git push origin v1.3.3
     ```
3. Once the workflow finishes (~3–5 minutes), download your `.exe` and `.msi` installers from the **Releases** tab.

---

## Local Development

```powershell
# Install dependencies
npm install

# Run web preview locally on port 3000
npm run dev

# Build production web bundle
npm run build
```

To build the native Windows `.exe` locally (requires [Rust](https://rustup.rs)):
```powershell
npx @tauri-apps/cli icon src-tauri/icons/icon.png
npx @tauri-apps/cli build
```
