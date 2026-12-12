use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow, WindowEvent,
};

#[derive(Serialize)]
struct WindowsBluetoothDevice {
    name: String,
    address: String,
    connected: bool,
    remembered: bool,
}

#[cfg(target_os = "windows")]
fn enumerate_windows_bluetooth() -> Vec<WindowsBluetoothDevice> {
    use std::mem;
    use windows_sys::Win32::Devices::Bluetooth::{
        BluetoothFindDeviceClose, BluetoothFindFirstDevice, BluetoothFindNextDevice,
        BLUETOOTH_DEVICE_INFO, BLUETOOTH_DEVICE_SEARCH_PARAMS,
    };

    let mut results = Vec::new();

    unsafe {
        let mut search_params: BLUETOOTH_DEVICE_SEARCH_PARAMS = mem::zeroed();
        search_params.dwSize = mem::size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32;
        search_params.fReturnAuthenticated = 1;
        search_params.fReturnRemembered = 1;
        search_params.fReturnConnected = 1;
        search_params.fReturnUnknown = 0;
        search_params.fIssueInquiry = 0;
        search_params.cTimeoutMultiplier = 0;

        let mut device_info: BLUETOOTH_DEVICE_INFO = mem::zeroed();
        device_info.dwSize = mem::size_of::<BLUETOOTH_DEVICE_INFO>() as u32;

        let handle = BluetoothFindFirstDevice(&search_params, &mut device_info);
        if handle.is_null() {
            return results;
        }

        loop {
            let len = device_info
                .szName
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(device_info.szName.len());
            let name = String::from_utf16_lossy(&device_info.szName[..len])
                .trim()
                .to_string();
            let raw_addr = device_info.Address.Anonymous.ullLong;
            let address = format!(
                "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
                (raw_addr >> 40) & 0xFF,
                (raw_addr >> 32) & 0xFF,
                (raw_addr >> 24) & 0xFF,
                (raw_addr >> 16) & 0xFF,
                (raw_addr >> 8) & 0xFF,
                raw_addr & 0xFF
            );

            if !name.is_empty() {
                results.push(WindowsBluetoothDevice {
                    name,
                    address,
                    connected: device_info.fConnected != 0,
                    remembered: device_info.fRemembered != 0,
                });
            }

            device_info = mem::zeroed();
            device_info.dwSize = mem::size_of::<BLUETOOTH_DEVICE_INFO>() as u32;
            if BluetoothFindNextDevice(handle, &mut device_info) == 0 {
                break;
            }
        }

        BluetoothFindDeviceClose(handle);
    }

    results
}

#[cfg(not(target_os = "windows"))]
fn enumerate_windows_bluetooth() -> Vec<WindowsBluetoothDevice> {
    Vec::new()
}

fn position_tray_flyout(flyout: &WebviewWindow) {
    if let Ok(Some(monitor)) = flyout.primary_monitor() {
        let monitor_pos = monitor.position();
        let monitor_size = monitor.size();
        let scale = monitor.scale_factor();
        let win_size = flyout.outer_size().unwrap_or(PhysicalSize {
            width: (360.0 * scale) as u32,
            height: (508.0 * scale) as u32,
        });
        let margin_right = (12.0 * scale) as i32;
        let taskbar_height = (56.0 * scale) as i32;
        let x = monitor_pos.x + monitor_size.width as i32 - win_size.width as i32 - margin_right;
        let y =
            monitor_pos.y + monitor_size.height as i32 - win_size.height as i32 - taskbar_height;
        let _ = flyout.set_position(PhysicalPosition::new(x, y));
    }
}

fn toggle_flyout_window(app: &AppHandle) {
    if let Some(flyout) = app.get_webview_window("tray-flyout") {
        if flyout.is_visible().unwrap_or(false) {
            let _ = flyout.hide();
        } else {
            position_tray_flyout(&flyout);
            let _ = flyout.show();
            let _ = flyout.set_focus();
        }
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(flyout) = app.get_webview_window("tray-flyout") {
        let _ = flyout.hide();
    }
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}

#[tauri::command]
fn list_windows_bluetooth_devices() -> Vec<WindowsBluetoothDevice> {
    enumerate_windows_bluetooth()
}

#[tauri::command]
fn open_main_window(app: AppHandle) {
    show_main_window(&app);
}

#[tauri::command]
fn hide_main_window(app: AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.hide();
    }
}

#[tauri::command]
fn toggle_tray_flyout(app: AppHandle) {
    toggle_flyout_window(&app);
}

#[tauri::command]
fn hide_tray_flyout(app: AppHandle) {
    if let Some(flyout) = app.get_webview_window("tray-flyout") {
        let _ = flyout.hide();
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            list_windows_bluetooth_devices,
            open_main_window,
            hide_main_window,
            toggle_tray_flyout,
            hide_tray_flyout,
            quit_app
        ])
        .setup(|app| {
            let quick_item =
                MenuItem::with_id(app, "quick", "Quick Controls", true, None::<&str>)?;
            let open_item =
                MenuItem::with_id(app, "open", "Open Nothing X", true, None::<&str>)?;
            let quit_item =
                MenuItem::with_id(app, "quit", "Quit Nothing X", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&quick_item, &open_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("Nothing X for Windows")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quick" => toggle_flyout_window(app),
                    "open" => show_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_flyout_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            tray_builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label();
            match event {
                // Closing the main window hides it quietly into the Windows system tray
                WindowEvent::CloseRequested { api, .. } if label == "main" => {
                    let _ = window.hide();
                    api.prevent_close();
                }
                // Clicking outside the independent tray flyout auto-hides it
                WindowEvent::Focused(false) if label == "tray-flyout" => {
                    let _ = window.hide();
                }
                WindowEvent::CloseRequested { api, .. } if label == "tray-flyout" => {
                    let _ = window.hide();
                    api.prevent_close();
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Nothing X for Windows");
}
