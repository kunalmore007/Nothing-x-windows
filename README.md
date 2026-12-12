# Nothing X for Windows

A minimal, glossy dark-mode desktop companion app for **Nothing** and **CMF** audio devices on Windows—built for smooth translucent visuals, system tray quick controls, and ultra-low RAM usage on low-end hardware.

Inspired by [`yashraut362/nothing-x-mac`](https://github.com/yashraut362/nothing-x-mac).

---

## Download for Windows

> Replace `<YOUR-USERNAME>` with your GitHub username after pushing this repository.

**[Download Latest Windows Installer (.exe)](https://github.com/<YOUR-USERNAME>/nothing-x-windows/releases/latest)**

### Quick Install
1. Download the `.exe` installer from the **Releases** page above.
2. Run the installer and launch **Nothing X**.
3. Pair your Nothing or CMF earbuds in Windows **Settings → Bluetooth & devices**, then click **Connect Bluetooth** inside Nothing X.

---

## Key Features

- **Minimal Glossy Dark UI**: Smooth translucent acrylic windows with subtle accent lighting.
- **Low-RAM Lite Mode**: Toggle **Device & System → Low-RAM Lite** to disable blur compositing and ambient shaders for low-end laptops and integrated GPUs.
- **Windows System Tray Quick Controls**: Click the Nothing X tray icon (or press `Alt+N`) for instant battery checks, ANC switching, EQ presets, Low Latency, and Find My Buds—even when the main window is minimized to tray.
- **Full Audio Controls**:
  - Real-time Left, Right, and Case battery monitoring
  - Active Noise Cancellation (High / Mid / Low / Adaptive), Transparency, Off, and Wind Noise Reduction
  - 3-Band Graphic Equalizer with live SVG curve, Bass Enhance (Levels 1–5), Spatial Audio, Personal Sound, and live audio auditioning
  - Per-earbud Gesture Remapping + CMF Smart Dial controls
  - Dual Connection host switching & Find My Buds stereo locator chirp
- **Zero-Account Bluetooth RFCOMM**: Communicates directly with Nothing/CMF hardware over Bluetooth Serial Port Profile (RFCOMM)—no cloud sign-in required.

## Supported Devices

- Nothing Ear (2024)
- Nothing Ear (a)
- Nothing Ear (2)
- Nothing Headphone (1)
- CMF Buds Pro 2
- CMF Buds 2

---

## How to Publish a New Downloadable Release

This repository includes an automated GitHub Actions workflow (`.github/workflows/release-windows.yml`) that builds a lightweight native Windows `.exe` installer (powered by Tauri + Windows WebView2) and attaches it to a GitHub Release automatically.

1. Push this repository to GitHub:
   ```powershell
   git init
   git add .
   git commit -m "Initial release of Nothing X for Windows"
   git branch -M main
   git remote add origin https://github.com/<YOUR-USERNAME>/nothing-x-windows.git
   git push -u origin main
   ```
2. In your GitHub repository, go to **Settings → Actions → General → Workflow permissions** and select **Read and write permissions**, then click **Save**.
3. Create and push a version tag to trigger the automatic Windows build:
   ```powershell
   git tag v1.0.0
   git push origin v1.0.0
   ```
4. Wait ~3–5 minutes for the **Build & Release Windows App** workflow under the **Actions** tab to finish.
5. Open your repository's **Releases** tab—your Windows `.exe` and `.msi` installers will be published as a draft release ready to publish and share!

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
