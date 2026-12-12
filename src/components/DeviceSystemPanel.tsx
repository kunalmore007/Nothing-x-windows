import React from 'react';
import {
  Bluetooth,
  Download,
  Laptop,
  Radio,
  RefreshCw,
  Smartphone,
  Square,
  Volume2,
} from 'lucide-react';
import { isWebSerialSupported } from '../services/nothingProtocol';
import type {
  AccentTone,
  AppPreferences,
  ConnectionStatus,
  DeviceRuntimeState,
  GraphicsMode,
  NothingDeviceSpec,
} from '../types/nothing';
import { ToggleSwitch } from './ToggleSwitch';

interface DeviceSystemPanelProps {
  device: NothingDeviceSpec | null;
  state: DeviceRuntimeState | null;
  preferences: AppPreferences;
  connection: ConnectionStatus;
  ringingSide: 'left' | 'right' | 'both' | null;
  onToggleInEar: (val: boolean) => void;
  onToggleLowLatency: (val: boolean) => void;
  onToggleDualConnection: (val: boolean) => void;
  onActivateHost: (hostId: string) => void;
  onRingBuds: (side: 'left' | 'right' | 'both' | null) => void;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  onConnectBluetooth: () => void;
  onDisconnectBluetooth: () => void;
  onScanWindowsBluetooth: () => void;
  onToggleDemoMode: (enabled: boolean) => void;
}

export const DeviceSystemPanel: React.FC<DeviceSystemPanelProps> = ({
  device,
  state,
  preferences,
  connection,
  ringingSide,
  onToggleInEar,
  onToggleLowLatency,
  onToggleDualConnection,
  onActivateHost,
  onRingBuds,
  onUpdatePreferences,
  onConnectBluetooth,
  onDisconnectBluetooth,
  onScanWindowsBluetooth,
  onToggleDemoMode,
}) => {
  const surfaceClass =
    preferences.graphicsMode === 'acrylic' ? 'nx-surface' : 'nx-surface-lite';
  const serialSupported = isWebSerialSupported();
  const hardwareControlsActive =
    (connection.mode === 'rfcomm' || connection.mode === 'demo') && device !== null && state !== null;

  const handleDownloadWindowsTrayScript = () => {
    const appUrl = window.location.origin;
    const scriptContent = [
      '# Nothing X for Windows — Lightweight System Tray Launcher',
      '# Launches Nothing X in a low-RAM Edge/Chrome app window with a native Windows tray icon.',
      'Add-Type -AssemblyName System.Windows.Forms',
      'Add-Type -AssemblyName System.Drawing',
      '',
      `$AppUrl = "${appUrl}"`,
      '$BrowserPath = @(',
      '  "$env:ProgramFiles(x86)\\Microsoft\\Edge\\Application\\msedge.exe",',
      '  "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe",',
      '  "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe"',
      ') | Where-Object { Test-Path $_ } | Select-Object -First 1',
      '',
      'function Open-NothingX {',
      '  if ($BrowserPath) {',
      '    Start-Process $BrowserPath -ArgumentList "--app=$AppUrl --window-size=1120,740 --disable-extensions"',
      '  } else {',
      '    Start-Process $AppUrl',
      '  }',
      '}',
      '',
      '$NotifyIcon = New-Object System.Windows.Forms.NotifyIcon',
      '$NotifyIcon.Icon = [System.Drawing.SystemIcons]::Application',
      '$NotifyIcon.Text = "Nothing X for Windows"',
      '$NotifyIcon.Visible = $true',
      '',
      '$Menu = New-Object System.Windows.Forms.ContextMenuStrip',
      '$OpenItem = $Menu.Items.Add("Open Nothing X")',
      '$OpenItem.Add_Click({ Open-NothingX })',
      '$ExitItem = $Menu.Items.Add("Quit Nothing X")',
      '$ExitItem.Add_Click({ $NotifyIcon.Visible = $false; [System.Windows.Forms.Application]::Exit() })',
      '$NotifyIcon.ContextMenuStrip = $Menu',
      '$NotifyIcon.Add_MouseClick({ if ($_.Button -eq "Left") { Open-NothingX } })',
      '',
      'Open-NothingX',
      '[System.Windows.Forms.Application]::Run()',
    ].join('\r\n');

    const blob = new Blob([scriptContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'NothingX-Windows-Tray.ps1';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Device & System</h1>
        <p className="text-sm text-zinc-400">
          Hardware features, Bluetooth RFCOMM connection, Windows tray behavior, and low-RAM
          optimization.
        </p>
      </div>

      {/* Hardware Controls (Only active when RFCOMM or Demo Mode is enabled) */}
      {hardwareControlsActive ? (
        <>
          <section className={`rounded-xl p-5 space-y-4 ${surfaceClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Find My Buds</h2>
                <p className="text-xs text-zinc-400">
                  Plays a high-clarity acoustic chirp in the selected channel to locate misplaced
                  earbuds.
                </p>
              </div>
              {ringingSide && (
                <button
                  type="button"
                  onClick={() => onRingBuds(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#D71921] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#b8151c] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Stop Ringing</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(
                [
                  { id: 'left', label: device.capabilities.isOverEar ? 'Left Channel' : 'Ring Left' },
                  {
                    id: 'right',
                    label: device.capabilities.isOverEar ? 'Right Channel' : 'Ring Right',
                  },
                  { id: 'both', label: 'Ring Both' },
                ] as const
              ).map((btn) => {
                const active = ringingSide === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => onRingBuds(active ? null : btn.id)}
                    className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-[#D71921]/70 bg-[#D71921]/20 text-white'
                        : 'border-white/[0.08] bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>{active ? 'Ringing...' : btn.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className={`divide-y divide-white/[0.07] rounded-xl px-5 ${surfaceClass}`}>
            <div className="flex items-center justify-between gap-4 py-4">
              <div>
                <div className="text-sm font-medium text-zinc-100">In-Ear Detection</div>
                <div className="text-xs text-zinc-400">
                  Automatically pauses playback when removed and resumes on re-insertion.
                </div>
              </div>
              <ToggleSwitch
                checked={state.inEarDetection}
                onChange={onToggleInEar}
                label="Toggle In-Ear Detection"
              />
            </div>

            <div className="flex items-center justify-between gap-4 py-4">
              <div>
                <div className="text-sm font-medium text-zinc-100">Low Latency Mode</div>
                <div className="text-xs text-zinc-400">
                  Prioritizes tighter Bluetooth audio sync for Windows games and timelines.
                </div>
              </div>
              <ToggleSwitch
                checked={state.lowLatency}
                onChange={onToggleLowLatency}
                label="Toggle Low Latency Mode"
              />
            </div>

            {device.capabilities.supportsDualConnection && (
              <div className="space-y-4 py-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-zinc-100">Dual Connection</div>
                    <div className="text-xs text-zinc-400">
                      Stay connected to Windows and your phone simultaneously.
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={state.dualConnection}
                    onChange={onToggleDualConnection}
                    label="Toggle Dual Connection"
                  />
                </div>

                {state.dualConnection && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {state.pairedHosts.map((host) => (
                      <button
                        key={host.id}
                        type="button"
                        onClick={() => onActivateHost(host.id)}
                        className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors cursor-pointer ${
                          host.active
                            ? 'border-white/25 bg-white/[0.09]'
                            : 'border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {host.platform === 'Windows' ? (
                            <Laptop className="h-4 w-4 shrink-0 text-zinc-300" />
                          ) : (
                            <Smartphone className="h-4 w-4 shrink-0 text-zinc-300" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {host.name}
                            </div>
                            <div className="text-xs text-zinc-400">
                              {host.platform} · {host.active ? 'Active audio' : 'Standby'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                            host.active ? 'text-[#D71921]' : 'text-zinc-500'
                          }`}
                        >
                          {host.active ? 'Active' : 'Switch'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <div className="border-t border-white/[0.07]" />
        </>
      ) : (
        <section className={`rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 ${surfaceClass}`}>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-white">
              {connection.mode === 'bluetooth_audio' && device
                ? `${connection.detectedName || device.name} detected on Windows Bluetooth`
                : 'No active RFCOMM device linked'}
            </div>
            <p className="text-xs text-zinc-400">
              Hardware toggles (Find My Buds, In-Ear Detection, Low Latency, Dual Connection) unlock
              automatically once Bluetooth RFCOMM is connected.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onScanWindowsBluetooth}
              disabled={connection.scanning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.1] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${connection.scanning ? 'animate-spin' : ''}`} />
              <span>Scan</span>
            </button>
            <button
              type="button"
              onClick={onConnectBluetooth}
              disabled={connection.connecting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Bluetooth className="h-3.5 w-3.5" />
              <span>{connection.connecting ? 'Connecting...' : 'Link RFCOMM'}</span>
            </button>
          </div>
        </section>
      )}

      {/* Windows Optimization & Appearance */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">
            Windows Optimization & Appearance
          </h2>
          <p className="text-xs text-zinc-400">
            Tune GPU compositing, accent lighting, and system tray integration for your PC.
          </p>
        </div>

        <div className={`divide-y divide-white/[0.07] rounded-xl px-5 ${surfaceClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">Window Surface Profile</div>
              <div className="text-xs text-zinc-400">
                Switch to Low-RAM Lite on older integrated GPUs to remove blur compositing.
              </div>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.02] p-1">
              {(
                [
                  { id: 'acrylic', label: 'Glossy Acrylic' },
                  { id: 'lite', label: 'Low-RAM Lite' },
                ] as Array<{ id: GraphicsMode; label: string }>
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ graphicsMode: mode.id })}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    preferences.graphicsMode === mode.id
                      ? 'bg-white/[0.14] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">Subtle Accent Lighting</div>
              <div className="text-xs text-zinc-400">
                Soft radial halo behind hardware visuals and active noise states.
              </div>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.02] p-1">
              {(
                [
                  { id: 'crimson', label: 'Nothing Red' },
                  { id: 'silver', label: 'Cool Silver' },
                  { id: 'off', label: 'Off' },
                ] as Array<{ id: AccentTone; label: string }>
              ).map((tone) => (
                <button
                  key={tone.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ accentTone: tone.id })}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    preferences.accentTone === tone.id
                      ? 'bg-white/[0.14] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tone.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">Start with Windows</div>
              <div className="text-xs text-zinc-400">
                Launch silently in the notification tray on Windows sign-in.
              </div>
            </div>
            <ToggleSwitch
              checked={preferences.launchAtStartup}
              onChange={(val) => onUpdatePreferences({ launchAtStartup: val })}
              label="Start with Windows"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">Close Window to System Tray</div>
              <div className="text-xs text-zinc-400">
                Keep quick controls accessible from the bottom-right tray icon.
              </div>
            </div>
            <ToggleSwitch
              checked={preferences.closeToTray}
              onChange={(val) => onUpdatePreferences({ closeToTray: val })}
              label="Close Window to System Tray"
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-4">
            <div>
              <div className="text-sm font-medium text-zinc-100">Interactive Demo Mode</div>
              <div className="text-xs text-zinc-400">
                Simulate any Nothing or CMF model locally without hardware connected.
              </div>
            </div>
            <ToggleSwitch
              checked={connection.mode === 'demo'}
              onChange={onToggleDemoMode}
              label="Toggle Interactive Demo Mode"
            />
          </div>
        </div>
      </section>

      {/* Real Windows Bluetooth RFCOMM + Native Tray Script Export */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={`rounded-xl p-5 flex flex-col justify-between gap-4 ${surfaceClass}`}>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Bluetooth className="h-4 w-4 text-zinc-300" />
              <span>Bluetooth RFCOMM Bridge</span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-400">
              Connects directly to paired Nothing & CMF hardware over Windows Bluetooth Serial
              Port Profile without cloud accounts.
            </p>
            {connection.lastError && (
              <p className="text-xs text-[#ff6b72] pt-1">{connection.lastError}</p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-zinc-400">
              {connection.mode === 'rfcomm'
                ? `Connected · ${connection.portLabel}`
                : connection.mode === 'bluetooth_audio'
                ? `Audio Detected · ${connection.detectedName || device?.name}`
                : serialSupported
                ? 'Waiting for Bluetooth RFCOMM'
                : 'Requires Web Serial (Edge / Chrome)'}
            </span>
            {connection.mode === 'rfcomm' ? (
              <button
                type="button"
                onClick={onDisconnectBluetooth}
                className="rounded-lg border border-white/15 bg-white/[0.08] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.14] transition-colors cursor-pointer whitespace-nowrap"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={onConnectBluetooth}
                disabled={connection.connecting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Radio className="h-3.5 w-3.5" />
                <span>{connection.connecting ? 'Pairing...' : 'Pair Bluetooth'}</span>
              </button>
            )}
          </div>
        </div>

        <div className={`rounded-xl p-5 flex flex-col justify-between gap-4 ${surfaceClass}`}>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Download className="h-4 w-4 text-zinc-300" />
              <span>Windows Tray Launcher Script</span>
            </div>
            <p className="text-xs leading-relaxed text-zinc-400">
              Download a zero-dependency PowerShell tray host that opens Nothing X in a sleek
              frameless Edge/Chrome window directly from your Windows system tray.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="font-mono-tabular text-xs text-zinc-400">
              NothingX-Windows-Tray.ps1
            </span>
            <button
              type="button"
              onClick={handleDownloadWindowsTrayScript}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.07] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/[0.13] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Script</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
