use serde::Serialize;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow, WindowEvent,
};

#[derive(Serialize, Clone)]
struct WindowsBluetoothDevice {
    name: String,
    address: String,
    connected: bool,
    remembered: bool,
}

#[derive(Serialize, Clone)]
struct NativeRfcommState {
    connected: bool,
    address: Option<String>,
    name: Option<String>,
    channel: Option<String>,
    rx_chunks: Vec<Vec<u8>>,
    last_error: Option<String>,
}

struct RfcommInner {
    connected: bool,
    address: Option<String>,
    name: Option<String>,
    channel: Option<String>,
    rx_queue: VecDeque<Vec<u8>>,
    last_error: Option<String>,
    #[cfg(target_os = "windows")]
    socket_handle: Option<usize>,
}

impl Default for RfcommInner {
    fn default() -> Self {
        Self {
            connected: false,
            address: None,
            name: None,
            channel: None,
            rx_queue: VecDeque::new(),
            last_error: None,
            #[cfg(target_os = "windows")]
            socket_handle: None,
        }
    }
}

#[derive(Clone, Default)]
struct RfcommManager {
    inner: Arc<Mutex<RfcommInner>>,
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

#[cfg(target_os = "windows")]
fn close_windows_socket(sock: usize) {
    use windows_sys::Win32::Networking::WinSock::{closesocket, shutdown, SD_BOTH};
    unsafe {
        let _ = shutdown(sock, SD_BOTH as i32);
        let _ = closesocket(sock);
    }
}

#[cfg(target_os = "windows")]
fn connect_windows_rfcomm(
    manager: RfcommManager,
    address_str: String,
    device_name: String,
) -> Result<String, String> {
    use std::mem;
    use std::thread;
    use windows_sys::core::GUID;
    use windows_sys::Win32::Devices::Bluetooth::SOCKADDR_BTH;
    use windows_sys::Win32::Networking::WinSock::{
        closesocket, connect, recv, socket, WSAGetLastError, WSAStartup, INVALID_SOCKET, SOCKADDR,
        SOCKET_ERROR, SOCK_STREAM, WSADATA,
    };

    const AF_BTH_CONST: u16 = 32;
    const BTHPROTO_RFCOMM_CONST: i32 = 3;

    let clean_hex = address_str.replace(':', "").replace('-', "");
    let bt_addr = u64::from_str_radix(&clean_hex, 16)
        .map_err(|_| format!("Invalid Bluetooth address: {}", address_str))?;

    // Close any previous socket before opening a fresh RFCOMM link
    {
        let mut guard = manager.inner.lock().unwrap();
        if let Some(old_sock) = guard.socket_handle.take() {
            close_windows_socket(old_sock);
        }
        guard.connected = false;
        guard.rx_queue.clear();
        guard.last_error = None;
    }

    unsafe {
        let mut wsa_data: WSADATA = mem::zeroed();
        let wsa_res = WSAStartup(0x0202, &mut wsa_data);
        if wsa_res != 0 {
            return Err(format!("Windows Winsock init failed (code {})", wsa_res));
        }

        // Primary Nothing / CMF RFCOMM Service UUIDs
        let nothing_primary_uuid = GUID {
            data1: 0xaeac4a03,
            data2: 0xdff5,
            data3: 0x498f,
            data4: [0x84, 0x3a, 0x34, 0x48, 0x7c, 0xf1, 0x33, 0xeb],
        };
        let nothing_alt_uuid = GUID {
            data1: 0x91c10d9c,
            data2: 0xaaef,
            data3: 0x42bd,
            data4: [0xb6, 0xd6, 0x8a, 0x64, 0x8c, 0x19, 0x21, 0x3d],
        };
        let null_uuid = GUID {
            data1: 0,
            data2: 0,
            data3: 0,
            data4: [0; 8],
        };

        // Attempt SDP UUID resolution first, then probe common Nothing/CMF RFCOMM channels
        let mut attempts: Vec<(GUID, u32, String)> = vec![
            (nothing_primary_uuid, 0, "Nothing RFCOMM UUID".to_string()),
            (nothing_alt_uuid, 0, "Nothing Alt RFCOMM UUID".to_string()),
        ];
        for ch in [15u32, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] {
            attempts.push((null_uuid, ch, format!("RFCOMM Channel {}", ch)));
        }

        let mut connected_sock: Option<(usize, String)> = None;
        let mut last_wsa_err = 0i32;

        for (uuid, port, label) in attempts {
            let sock = socket(AF_BTH_CONST as i32, SOCK_STREAM as i32, BTHPROTO_RFCOMM_CONST);
            if sock == INVALID_SOCKET {
                last_wsa_err = WSAGetLastError();
                continue;
            }

            let mut sa: SOCKADDR_BTH = mem::zeroed();
            sa.addressFamily = AF_BTH_CONST;
            sa.btAddr = bt_addr;
            sa.serviceClassId = uuid;
            sa.port = port;

            let res = connect(
                sock,
                &sa as *const SOCKADDR_BTH as *const SOCKADDR,
                mem::size_of::<SOCKADDR_BTH>() as i32,
            );
            if res != SOCKET_ERROR {
                connected_sock = Some((sock, label));
                break;
            } else {
                last_wsa_err = WSAGetLastError();
                let _ = closesocket(sock);
            }
        }

        let (sock, channel_label) = match connected_sock {
            Some(pair) => pair,
            None => {
                let err_msg = format!(
                    "Could not open Bluetooth RFCOMM control channel to {} (WinSock error {}). Make sure the earbuds are out of the case and actively connected to Windows.",
                    device_name, last_wsa_err
                );
                let mut guard = manager.inner.lock().unwrap();
                guard.last_error = Some(err_msg.clone());
                return Err(err_msg);
            }
        };

        {
            let mut guard = manager.inner.lock().unwrap();
            guard.socket_handle = Some(sock);
            guard.connected = true;
            guard.address = Some(address_str);
            guard.name = Some(device_name);
            guard.channel = Some(channel_label.clone());
            guard.last_error = None;
        }

        // Spawn lightweight background reader thread for incoming battery / model / ANC frames
        let reader_manager = manager.clone();
        thread::spawn(move || {
            let mut buf = [0u8; 512];
            loop {
                let n = recv(sock, buf.as_mut_ptr(), buf.len() as i32, 0);
                if n <= 0 {
                    break;
                }
                let chunk = buf[..n as usize].to_vec();
                let mut guard = reader_manager.inner.lock().unwrap();
                if guard.rx_queue.len() > 64 {
                    guard.rx_queue.pop_front();
                }
                guard.rx_queue.push_back(chunk);
            }

            let mut guard = reader_manager.inner.lock().unwrap();
            if guard.socket_handle == Some(sock) {
                guard.socket_handle = None;
                guard.connected = false;
            }
            let _ = closesocket(sock);
        });

        Ok(channel_label)
    }
}

#[cfg(not(target_os = "windows"))]
fn connect_windows_rfcomm(
    _manager: RfcommManager,
    _address_str: String,
    _device_name: String,
) -> Result<String, String> {
    Err("Native Winsock Bluetooth RFCOMM is only available on Windows.".to_string())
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
async fn rfcomm_connect(
    state: State<'_, RfcommManager>,
    address: String,
    name: String,
) -> Result<String, String> {
    let mgr = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || connect_windows_rfcomm(mgr, address, name))
        .await
        .map_err(|e| format!("Bluetooth task error: {}", e))?
}

#[tauri::command]
fn rfcomm_disconnect(state: State<'_, RfcommManager>) {
    let mut guard = state.inner.lock().unwrap();
    #[cfg(target_os = "windows")]
    if let Some(sock) = guard.socket_handle.take() {
        close_windows_socket(sock);
    }
    guard.connected = false;
    guard.address = None;
    guard.name = None;
    guard.channel = None;
    guard.rx_queue.clear();
}

#[tauri::command]
fn rfcomm_send(state: State<'_, RfcommManager>, bytes: Vec<u8>) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Networking::WinSock::{send, WSAGetLastError, SOCKET_ERROR};
        let guard = state.inner.lock().unwrap();
        let sock = guard
            .socket_handle
            .ok_or_else(|| "RFCOMM socket is not connected.".to_string())?;
        let sent = unsafe { send(sock, bytes.as_ptr(), bytes.len() as i32, 0) };
        if sent == SOCKET_ERROR {
            let err = unsafe { WSAGetLastError() };
            return Err(format!("RFCOMM send failed (WinSock error {})", err));
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (state, bytes);
        Err("Native RFCOMM send is only available on Windows.".to_string())
    }
}

#[tauri::command]
fn rfcomm_poll_state(state: State<'_, RfcommManager>) -> NativeRfcommState {
    let mut guard = state.inner.lock().unwrap();
    let rx_chunks: Vec<Vec<u8>> = guard.rx_queue.drain(..).collect();
    NativeRfcommState {
        connected: guard.connected,
        address: guard.address.clone(),
        name: guard.name.clone(),
        channel: guard.channel.clone(),
        rx_chunks,
        last_error: guard.last_error.clone(),
    }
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
        .manage(RfcommManager::default())
        .invoke_handler(tauri::generate_handler![
            list_windows_bluetooth_devices,
            rfcomm_connect,
            rfcomm_disconnect,
            rfcomm_send,
            rfcomm_poll_state,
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
                WindowEvent::CloseRequested { api, .. } if label == "main" => {
                    let _ = window.hide();
                    api.prevent_close();
                }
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
