use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WindowEvent,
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
            let name = String::from_utf16_lossy(&device_info.szName[..len]).trim().to_string();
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

#[tauri::command]
fn list_windows_bluetooth_devices() -> Vec<WindowsBluetoothDevice> {
    enumerate_windows_bluetooth()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![list_windows_bluetooth_devices])
        .setup(|app| {
            let toggle_item =
                MenuItem::with_id(app, "toggle", "Show / Hide Nothing X", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Nothing X", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Nothing X for Windows")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => {
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_visible().unwrap_or(false) {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_visible().unwrap_or(false) {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            tray_builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Nothing X for Windows");
}
