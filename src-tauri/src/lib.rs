use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow, WindowEvent,
};

const TRAY_ID: &str = "nothing-x-tray";
const RFCOMM_STATE_EVENT: &str = "rfcomm://state";

#[derive(Serialize, Clone)]
struct WindowsBluetoothDevice {
    name: String,
    address: String,
    connected: bool,
    remembered: bool,
    battery: Option<u8>,
}

#[derive(Serialize, Clone, Default, PartialEq, Eq)]
struct BatterySnapshot {
    left: Option<u8>,
    right: Option<u8>,
    case: Option<u8>,
    left_charging: bool,
    right_charging: bool,
    case_charging: bool,
    system_level: Option<u8>,
    source: Option<String>,
}

impl BatterySnapshot {
    fn has_rfcomm_data(&self) -> bool {
        self.left.is_some() || self.right.is_some() || self.case.is_some()
    }
}

#[derive(Serialize, Clone)]
struct NativeRfcommState {
    state_rev: u64,
    connected: bool,
    connecting: bool,
    address: Option<String>,
    name: Option<String>,
    channel: Option<String>,
    battery: BatterySnapshot,
    anc_mode: Option<String>,
    anc_intensity: Option<String>,
    eq_preset: Option<String>,
    bass_enhance: Option<bool>,
    bass_enhance_level: Option<u8>,
    spatial_audio: Option<bool>,
    in_ear_detection: Option<bool>,
    low_latency: Option<bool>,
    firmware: Option<String>,
    last_error: Option<String>,
    rx_packet_count: u32,
}

struct RfcommInner {
    state_rev: u64,
    connected: bool,
    connecting: bool,
    address: Option<String>,
    name: Option<String>,
    channel: Option<String>,
    battery: BatterySnapshot,
    anc_mode: Option<String>,
    anc_intensity: Option<String>,
    anc_lock_until: Option<Instant>,
    eq_preset: Option<String>,
    bass_enhance: Option<bool>,
    bass_enhance_level: Option<u8>,
    spatial_audio: Option<bool>,
    in_ear_detection: Option<bool>,
    low_latency: Option<bool>,
    firmware: Option<String>,
    last_error: Option<String>,
    rx_packet_count: u32,
    tx_sequence: u8,
    #[cfg(target_os = "windows")]
    socket_handle: Option<usize>,
}

impl Default for RfcommInner {
    fn default() -> Self {
        Self {
            state_rev: 0,
            connected: false,
            connecting: false,
            address: None,
            name: None,
            channel: None,
            battery: BatterySnapshot::default(),
            anc_mode: None,
            anc_intensity: None,
            anc_lock_until: None,
            eq_preset: None,
            bass_enhance: None,
            bass_enhance_level: None,
            spatial_audio: None,
            in_ear_detection: None,
            low_latency: None,
            firmware: None,
            last_error: None,
            rx_packet_count: 0,
            tx_sequence: 1,
            #[cfg(target_os = "windows")]
            socket_handle: None,
        }
    }
}

impl RfcommInner {
    fn bump_rev(&mut self) {
        self.state_rev = self.state_rev.wrapping_add(1);
    }

    fn reset_telemetry(&mut self) {
        self.battery = BatterySnapshot::default();
        self.anc_mode = None;
        self.anc_intensity = None;
        self.anc_lock_until = None;
        self.eq_preset = None;
        self.bass_enhance = None;
        self.bass_enhance_level = None;
        self.spatial_audio = None;
        self.in_ear_detection = None;
        self.low_latency = None;
        self.firmware = None;
    }

    fn snapshot(&self) -> NativeRfcommState {
        NativeRfcommState {
            state_rev: self.state_rev,
            connected: self.connected,
            connecting: self.connecting,
            address: self.address.clone(),
            name: self.name.clone(),
            channel: self.channel.clone(),
            battery: self.battery.clone(),
            anc_mode: self.anc_mode.clone(),
            anc_intensity: self.anc_intensity.clone(),
            eq_preset: self.eq_preset.clone(),
            bass_enhance: self.bass_enhance,
            bass_enhance_level: self.bass_enhance_level,
            spatial_audio: self.spatial_audio,
            in_ear_detection: self.in_ear_detection,
            low_latency: self.low_latency,
            firmware: self.firmware.clone(),
            last_error: self.last_error.clone(),
            rx_packet_count: self.rx_packet_count,
        }
    }
}

#[derive(Clone, Default)]
struct RfcommManager {
    inner: Arc<Mutex<RfcommInner>>,
}

#[derive(Clone)]
struct AppBehaviorState {
    close_to_tray: Arc<AtomicBool>,
}

impl Default for AppBehaviorState {
    fn default() -> Self {
        Self {
            close_to_tray: Arc::new(AtomicBool::new(true)),
        }
    }
}

/// Standard CRC16-MODBUS checksum used in Nothing / CMF RFCOMM frames.
fn compute_crc16_modbus(bytes: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &b in bytes {
        crc ^= b as u16;
        for _ in 0..8 {
            if (crc & 0x0001) != 0 {
                crc = (crc >> 1) ^ 0xA001;
            } else {
                crc >>= 1;
            }
        }
    }
    crc
}

/// Builds a Nothing / CMF RFCOMM binary packet:
/// [0x55, 0x60, 0x01, cmdLo, cmdHi, payloadLen, 0x00, seq, ...payload, crcLo, crcHi]
fn build_nothing_packet(command_id: u16, payload: &[u8], sequence: u8) -> Vec<u8> {
    let mut frame = Vec::with_capacity(10 + payload.len());
    frame.push(0x55);
    frame.push(0x60);
    frame.push(0x01);
    frame.push((command_id & 0xFF) as u8);
    frame.push(((command_id >> 8) & 0xFF) as u8);
    frame.push(payload.len() as u8);
    frame.push(0x00);
    frame.push(sequence);
    frame.extend_from_slice(payload);
    let crc = compute_crc16_modbus(&frame);
    frame.push((crc & 0xFF) as u8);
    frame.push(((crc >> 8) & 0xFF) as u8);
    frame
}

/// Parses a single Nothing / CMF RFCOMM frame into canonical Rust telemetry state.
/// Returns true if any state changed.
fn parse_nothing_frame(cmd_le: u16, cmd_be: u16, payload: &[u8], inner: &mut RfcommInner) -> bool {
    inner.rx_packet_count = inner.rx_packet_count.wrapping_add(1);

    // 1. Battery telemetry packets:
    //    0x4007 (standard reply to 0xC007), 0xC007, 0xE001 (unsolicited push), 0x8007, 0x0007
    let is_battery_cmd = matches!(cmd_le, 0x4007 | 0xC007 | 0xE001 | 0x8007 | 0x0007)
        || matches!(cmd_be, 0x4007 | 0xC007 | 0xE001 | 0x8007 | 0x0007);

    if is_battery_cmd {
        let mut updated = false;

        // Format A: [count, id1, val1, id2, val2, ...] (Nothing / CMF standard layout)
        if payload.len() >= 3 {
            let count = payload[0] as usize;
            if (1..=6).contains(&count) && payload.len() >= 1 + count * 2 {
                for i in 0..count {
                    let offset = 1 + i * 2;
                    let id = payload[offset];
                    let raw = payload[offset + 1];
                    let charging = (raw & 0x80) != 0;
                    let pct = raw & 0x7F;
                    if raw == 0xFF || pct > 100 {
                        continue;
                    }
                    match id {
                        0x02 | 0x01 => {
                            inner.battery.left = Some(pct);
                            inner.battery.left_charging = charging;
                            updated = true;
                        }
                        0x03 => {
                            inner.battery.right = Some(pct);
                            inner.battery.right_charging = charging;
                            updated = true;
                        }
                        0x04 => {
                            inner.battery.case = Some(pct);
                            inner.battery.case_charging = charging;
                            updated = true;
                        }
                        _ => {}
                    }
                }
            }
        }

        // Format B: Fallback pair scan if no leading count byte was present
        if !updated && payload.len() >= 2 {
            let mut idx = 0;
            while idx + 1 < payload.len() {
                let id = payload[idx];
                let raw = payload[idx + 1];
                let charging = (raw & 0x80) != 0;
                let pct = raw & 0x7F;
                if matches!(id, 0x01..=0x04) && raw != 0xFF && pct <= 100 {
                    match id {
                        0x02 | 0x01 => {
                            inner.battery.left = Some(pct);
                            inner.battery.left_charging = charging;
                            updated = true;
                        }
                        0x03 => {
                            inner.battery.right = Some(pct);
                            inner.battery.right_charging = charging;
                            updated = true;
                        }
                        0x04 => {
                            inner.battery.case = Some(pct);
                            inner.battery.case_charging = charging;
                            updated = true;
                        }
                        _ => {}
                    }
                    idx += 2;
                } else {
                    idx += 1;
                }
            }
        }

        if updated {
            inner.battery.source = Some("rfcomm".to_string());
        }
        return updated;
    }

    // 2. Firmware / Model ASCII string packets (0x4042 / 0xC042 / 0x4006 / 0xC006)
    let is_firmware_cmd = matches!(cmd_le, 0x4042 | 0xC042 | 0x4006 | 0xC006)
        || matches!(cmd_be, 0x4042 | 0xC042 | 0x4006 | 0xC006);
    if is_firmware_cmd {
        let ascii: String = payload
            .iter()
            .copied()
            .filter(|&b| (32..=126).contains(&b))
            .map(|b| b as char)
            .collect();
        let trimmed = ascii.trim().to_string();
        if !trimmed.is_empty() {
            inner.firmware = Some(trimmed);
            return true;
        }
        return false;
    }

    // 3. Authoritative ANC state reports ONLY (0x401E reply to 0xC01E, 0xC01E, 0xE003 unsolicited push).
    //    NEVER parse 0x400F / 0xF00F ACK frames here because ACK status bytes (e.g. 0x01 = OK) are NOT ANC modes.
    let is_anc_state_cmd = matches!(cmd_le, 0x401E | 0xC01E | 0xE003)
        || matches!(cmd_be, 0x401E | 0xC01E | 0xE003);
    if is_anc_state_cmd && !payload.is_empty() {
        // Ignore stale in-flight ANC reports right after a user-initiated rfcomm_set_anc click
        if let Some(lock_until) = inner.anc_lock_until {
            if Instant::now() < lock_until {
                return false;
            }
        }
        let mode_byte = if payload.len() >= 2 {
            payload[1]
        } else {
            payload[0]
        };
        let decoded: Option<(&str, Option<&str>)> = match mode_byte {
            0x05 => Some(("off", None)),
            0x07 => Some(("transparency", None)),
            0x01 => Some(("anc", Some("high"))),
            0x02 => Some(("anc", Some("mid"))),
            0x03 => Some(("anc", Some("low"))),
            0x04 => Some(("anc", Some("adaptive"))),
            _ => None,
        };
        if let Some((mode_str, intensity_opt)) = decoded {
            let mut changed = false;
            if inner.anc_mode.as_deref() != Some(mode_str) {
                inner.anc_mode = Some(mode_str.to_string());
                changed = true;
            }
            if let Some(int_str) = intensity_opt {
                if inner.anc_intensity.as_deref() != Some(int_str) {
                    inner.anc_intensity = Some(int_str.to_string());
                    changed = true;
                }
            }
            return changed;
        }
    }

    // 4. EQ Preset state report (0x401F reply to 0xC01F)
    let is_eq_cmd = matches!(cmd_le, 0x401F | 0xC01F) || matches!(cmd_be, 0x401F | 0xC01F);
    if is_eq_cmd && !payload.is_empty() {
        let preset_opt = match payload[0] {
            0x00 => Some("balanced"),
            0x01 => Some("voice"),
            0x02 => Some("more_treble"),
            0x03 => Some("more_bass"),
            0x05 => Some("custom"),
            _ => None,
        };
        if let Some(p) = preset_opt {
            if inner.eq_preset.as_deref() != Some(p) {
                inner.eq_preset = Some(p.to_string());
                return true;
            }
        }
        return false;
    }

    // 5. Ultra Bass Enhance state report (0x4051 reply to 0xC051)
    let is_bass_cmd = matches!(cmd_le, 0x4051 | 0xC051) || matches!(cmd_be, 0x4051 | 0xC051);
    if is_bass_cmd && payload.len() >= 2 && (payload[0] == 0x00 || payload[0] == 0x01) && payload[1] <= 10 {
        let enabled = payload[0] == 0x01;
        let level = (payload[1] / 2).clamp(1, 5);
        let mut changed = false;
        if inner.bass_enhance != Some(enabled) {
            inner.bass_enhance = Some(enabled);
            changed = true;
        }
        if payload[1] >= 2 && inner.bass_enhance_level != Some(level) {
            inner.bass_enhance_level = Some(level);
            changed = true;
        }
        return changed;
    }

    // 6. Spatial Audio state report (0x404F reply to 0xC04F)
    let is_spatial_cmd = matches!(cmd_le, 0x404F | 0xC04F) || matches!(cmd_be, 0x404F | 0xC04F);
    if is_spatial_cmd && payload.len() == 1 && (payload[0] == 0x00 || payload[0] == 0x01) {
        let enabled = payload[0] == 0x01;
        if inner.spatial_audio != Some(enabled) {
            inner.spatial_audio = Some(enabled);
            return true;
        }
        return false;
    }

    // 7. In-Ear Detection state report (0x4004 reply to 0xC004)
    let is_inear_cmd = matches!(cmd_le, 0x4004 | 0xC004) || matches!(cmd_be, 0x4004 | 0xC004);
    if is_inear_cmd
        && payload.len() >= 3
        && payload[0] == 0x01
        && payload[1] == 0x01
        && (payload[2] == 0x00 || payload[2] == 0x01)
    {
        let enabled = payload[2] == 0x01;
        if inner.in_ear_detection != Some(enabled) {
            inner.in_ear_detection = Some(enabled);
            return true;
        }
        return false;
    }

    // 8. Low Latency state report (0x4040 reply to 0xC040)
    let is_latency_cmd = matches!(cmd_le, 0x4040 | 0xC040) || matches!(cmd_be, 0x4040 | 0xC040);
    if is_latency_cmd
        && payload.len() >= 2
        && (payload[0] == 0x01 || payload[0] == 0x02)
        && payload[1] == 0x00
    {
        let enabled = payload[0] == 0x01;
        if inner.low_latency != Some(enabled) {
            inner.low_latency = Some(enabled);
            return true;
        }
        return false;
    }

    false
}

fn drain_nothing_frames(rx_buf: &mut Vec<u8>, inner: &mut RfcommInner) -> bool {
    let mut any_changed = false;
    while rx_buf.len() >= 10 {
        if rx_buf[0] != 0x55 || rx_buf[1] != 0x60 {
            rx_buf.remove(0);
            continue;
        }
        let payload_len = rx_buf[5] as usize;
        let total_len = 8 + payload_len + 2;
        if rx_buf.len() < total_len {
            break;
        }
        let frame: Vec<u8> = rx_buf.drain(0..total_len).collect();
        let cmd_le = (frame[3] as u16) | ((frame[4] as u16) << 8);
        let cmd_be = ((frame[3] as u16) << 8) | (frame[4] as u16);
        let payload = &frame[8..(8 + payload_len)];
        if parse_nothing_frame(cmd_le, cmd_be, payload, inner) {
            any_changed = true;
        }
    }
    if any_changed {
        inner.bump_rev();
    }
    // Keep buffer bounded if stream ever contains non-Nothing noise
    if rx_buf.len() > 2048 {
        rx_buf.clear();
    }
    any_changed
}

fn format_tray_tooltip(state: &NativeRfcommState) -> String {
    let device_name = state.name.as_deref().unwrap_or("Nothing X");
    if !state.connected {
        return "Nothing X for Windows".to_string();
    }
    if state.battery.has_rfcomm_data() {
        let mut parts: Vec<String> = Vec::new();
        if let Some(l) = state.battery.left {
            parts.push(format!("L {}%", l));
        }
        if let Some(r) = state.battery.right {
            parts.push(format!("R {}%", r));
        }
        if let Some(c) = state.battery.case {
            parts.push(format!("Case {}%", c));
        }
        if !parts.is_empty() {
            return format!("{} · {}", device_name, parts.join(" · "));
        }
    }
    if let Some(sys) = state.battery.system_level {
        return format!("{} · {}%", device_name, sys);
    }
    format!("{} · Connected", device_name)
}

fn broadcast_rfcomm_state(app: &AppHandle, snapshot: &NativeRfcommState) {
    let _ = app.emit(RFCOMM_STATE_EVENT, snapshot);
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let tooltip = format_tray_tooltip(snapshot);
        let _ = tray.set_tooltip(Some(&tooltip));
    }
}

/// Reads the OS-reported Bluetooth battery percentage (`{104EA319-6EE2-4701-BD47-8DDBF425BBE5}, PID 2`)
/// directly from Windows PnP SetupAPI for any Bluetooth Classic (HFP) or BLE GATT device matching `mac_hex`.
#[cfg(target_os = "windows")]
fn read_windows_bluetooth_battery(mac_str: &str) -> Option<u8> {
    use std::ffi::c_void;
    use std::mem;
    use std::ptr;
    use windows_sys::core::GUID;

    #[repr(C)]
    struct DevPropKey {
        fmtid: GUID,
        pid: u32,
    }

    #[repr(C)]
    struct SpDevinfoData {
        cb_size: u32,
        class_guid: GUID,
        dev_inst: u32,
        reserved: usize,
    }

    #[link(name = "setupapi")]
    extern "system" {
        fn SetupDiGetClassDevsW(
            class_guid: *const GUID,
            enumerator: *const u16,
            hwnd_parent: *mut c_void,
            flags: u32,
        ) -> isize;
        fn SetupDiEnumDeviceInfo(
            dev_info_set: isize,
            member_index: u32,
            dev_info_data: *mut SpDevinfoData,
        ) -> i32;
        fn SetupDiGetDeviceInstanceIdW(
            dev_info_set: isize,
            dev_info_data: *const SpDevinfoData,
            device_instance_id: *mut u16,
            device_instance_id_size: u32,
            required_size: *mut u32,
        ) -> i32;
        fn SetupDiGetDevicePropertyW(
            dev_info_set: isize,
            dev_info_data: *const SpDevinfoData,
            property_key: *const DevPropKey,
            property_type: *mut u32,
            property_buffer: *mut u8,
            property_buffer_size: u32,
            required_size: *mut u32,
            flags: u32,
        ) -> i32;
        fn SetupDiDestroyDeviceInfoList(dev_info_set: isize) -> i32;
    }

    const INVALID_HANDLE: isize = -1;
    const DIGCF_PRESENT: u32 = 0x0000_0002;
    const DIGCF_ALLCLASSES: u32 = 0x0000_0004;
    const DEVPROP_TYPE_BYTE: u32 = 3;
    const DEVPROP_TYPE_UINT32: u32 = 7;

    let clean_mac = mac_str
        .replace(':', "")
        .replace('-', "")
        .to_ascii_uppercase();
    if clean_mac.len() < 8 {
        return None;
    }

    // DEVPKEY_Bluetooth_BatteryLevel = {104EA319-6EE2-4701-BD47-8DDBF425BBE5}, PID 2
    let battery_key = DevPropKey {
        fmtid: GUID {
            data1: 0x104e_a319,
            data2: 0x6ee2,
            data3: 0x4701,
            data4: [0xbd, 0x47, 0x8d, 0xdb, 0xf4, 0x25, 0xbb, 0xe5],
        },
        pid: 2,
    };

    let enumerators: [&[u16]; 3] = [
        &[
            b'B' as u16,
            b'T' as u16,
            b'H' as u16,
            b'E' as u16,
            b'N' as u16,
            b'U' as u16,
            b'M' as u16,
            0,
        ],
        &[
            b'B' as u16,
            b'T' as u16,
            b'H' as u16,
            b'L' as u16,
            b'E' as u16,
            0,
        ],
        &[
            b'B' as u16,
            b'T' as u16,
            b'H' as u16,
            b'L' as u16,
            b'E' as u16,
            b'D' as u16,
            b'E' as u16,
            b'V' as u16,
            b'I' as u16,
            b'C' as u16,
            b'E' as u16,
            0,
        ],
    ];

    unsafe {
        for enumerator in enumerators {
            let hdev = SetupDiGetClassDevsW(
                ptr::null(),
                enumerator.as_ptr(),
                ptr::null_mut(),
                DIGCF_PRESENT | DIGCF_ALLCLASSES,
            );
            if hdev == INVALID_HANDLE || hdev == 0 {
                continue;
            }

            let mut found_level: Option<u8> = None;
            let mut index: u32 = 0;

            loop {
                let mut dev_info: SpDevinfoData = mem::zeroed();
                dev_info.cb_size = mem::size_of::<SpDevinfoData>() as u32;
                if SetupDiEnumDeviceInfo(hdev, index, &mut dev_info) == 0 {
                    break;
                }
                index += 1;

                let mut id_buf = [0u16; 512];
                let mut req_id = 0u32;
                if SetupDiGetDeviceInstanceIdW(
                    hdev,
                    &dev_info,
                    id_buf.as_mut_ptr(),
                    id_buf.len() as u32,
                    &mut req_id,
                ) == 0
                {
                    continue;
                }

                let id_len = id_buf.iter().position(|&c| c == 0).unwrap_or(id_buf.len());
                let inst_id = String::from_utf16_lossy(&id_buf[..id_len]).to_ascii_uppercase();
                if !inst_id.contains(&clean_mac) {
                    continue;
                }

                let mut prop_type = 0u32;
                let mut prop_buf = [0u8; 8];
                let mut req_size = 0u32;
                if SetupDiGetDevicePropertyW(
                    hdev,
                    &dev_info,
                    &battery_key,
                    &mut prop_type,
                    prop_buf.as_mut_ptr(),
                    prop_buf.len() as u32,
                    &mut req_size,
                    0,
                ) != 0
                {
                    if prop_type == DEVPROP_TYPE_BYTE && req_size >= 1 && prop_buf[0] <= 100 {
                        found_level = Some(prop_buf[0]);
                        break;
                    } else if prop_type == DEVPROP_TYPE_UINT32 && req_size >= 4 {
                        let val = u32::from_le_bytes([
                            prop_buf[0],
                            prop_buf[1],
                            prop_buf[2],
                            prop_buf[3],
                        ]);
                        if val <= 100 {
                            found_level = Some(val as u8);
                            break;
                        }
                    }
                }
            }

            SetupDiDestroyDeviceInfoList(hdev);
            if found_level.is_some() {
                return found_level;
            }
        }
    }

    None
}

#[cfg(not(target_os = "windows"))]
fn read_windows_bluetooth_battery(_mac_str: &str) -> Option<u8> {
    None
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

            let is_connected = device_info.fConnected != 0;
            if !name.is_empty() {
                let battery = if is_connected {
                    read_windows_bluetooth_battery(&address)
                } else {
                    None
                };
                results.push(WindowsBluetoothDevice {
                    name,
                    address,
                    connected: is_connected,
                    remembered: device_info.fRemembered != 0,
                    battery,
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
fn send_windows_rfcomm_raw(sock: usize, bytes: &[u8]) -> Result<(), String> {
    use windows_sys::Win32::Networking::WinSock::{send, WSAGetLastError, SOCKET_ERROR};
    let sent = unsafe { send(sock, bytes.as_ptr(), bytes.len() as i32, 0) };
    if sent == SOCKET_ERROR {
        let err = unsafe { WSAGetLastError() };
        return Err(format!("RFCOMM send failed (WinSock error {})", err));
    }
    Ok(())
}

fn request_battery_query_now(manager: &RfcommManager, app: &AppHandle) {
    let (sock_opt, frame, addr_opt) = {
        let mut guard = manager.inner.lock().unwrap();
        let seq = guard.tx_sequence;
        guard.tx_sequence = guard.tx_sequence.wrapping_add(1);
        let frame = build_nothing_packet(0xC007, &[], seq);
        #[cfg(target_os = "windows")]
        let sock_opt = guard.socket_handle;
        #[cfg(not(target_os = "windows"))]
        let sock_opt: Option<usize> = None;
        (sock_opt, frame, guard.address.clone())
    };

    #[cfg(target_os = "windows")]
    if let Some(sock) = sock_opt {
        let _ = send_windows_rfcomm_raw(sock, &frame);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (sock_opt, frame);

    // Also refresh Windows OS Bluetooth HFP/GATT battery fallback
    if let Some(addr) = addr_opt {
        if let Some(sys_pct) = read_windows_bluetooth_battery(&addr) {
            let snapshot_opt = {
                let mut guard = manager.inner.lock().unwrap();
                if guard.battery.system_level != Some(sys_pct) {
                    guard.battery.system_level = Some(sys_pct);
                    if guard.battery.source.is_none() {
                        guard.battery.source = Some("windows_bt".to_string());
                    }
                    guard.bump_rev();
                    Some(guard.snapshot())
                } else {
                    None
                }
            };
            if let Some(snap) = snapshot_opt {
                broadcast_rfcomm_state(app, &snap);
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn connect_windows_rfcomm(
    app: AppHandle,
    manager: RfcommManager,
    address_str: String,
    device_name: String,
) -> Result<String, String> {
    use std::mem;
    use std::thread;
    use std::time::Duration;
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

    // Guard against concurrent duplicate connect attempts from main & tray-flyout
    {
        let mut guard = manager.inner.lock().unwrap();
        if guard.connected && guard.address.as_deref() == Some(address_str.as_str()) {
            return Ok(guard
                .channel
                .clone()
                .unwrap_or_else(|| "Windows RFCOMM".to_string()));
        }
        if guard.connecting {
            return Err("RFCOMM connection is already in progress.".to_string());
        }
        if let Some(old_sock) = guard.socket_handle.take() {
            close_windows_socket(old_sock);
        }
        guard.connected = false;
        guard.connecting = true;
        guard.reset_telemetry();
        guard.last_error = None;
        guard.bump_rev();
    }

    unsafe {
        let mut wsa_data: WSADATA = mem::zeroed();
        let wsa_res = WSAStartup(0x0202, &mut wsa_data);
        if wsa_res != 0 {
            let mut guard = manager.inner.lock().unwrap();
            guard.connecting = false;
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
        for ch in [15u32, 16, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] {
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
                let snapshot = {
                    let mut guard = manager.inner.lock().unwrap();
                    guard.connecting = false;
                    guard.last_error = Some(err_msg.clone());
                    guard.bump_rev();
                    guard.snapshot()
                };
                broadcast_rfcomm_state(&app, &snapshot);
                return Err(err_msg);
            }
        };

        // Pre-populate OS-reported Bluetooth battery immediately as instant fallback until RFCOMM per-bud frames arrive
        let os_battery = read_windows_bluetooth_battery(&address_str);

        let connected_snapshot = {
            let mut guard = manager.inner.lock().unwrap();
            guard.socket_handle = Some(sock);
            guard.connected = true;
            guard.connecting = false;
            guard.address = Some(address_str.clone());
            guard.name = Some(device_name);
            guard.channel = Some(channel_label.clone());
            guard.last_error = None;
            if let Some(pct) = os_battery {
                guard.battery.system_level = Some(pct);
                guard.battery.source = Some("windows_bt".to_string());
            }
            guard.bump_rev();
            guard.snapshot()
        };
        broadcast_rfcomm_state(&app, &connected_snapshot);

        // 1. Lightweight background reader thread: owns frame reassembly & canonical telemetry state
        let reader_manager = manager.clone();
        let reader_app = app.clone();
        thread::spawn(move || {
            let mut buf = [0u8; 512];
            let mut rx_buf: Vec<u8> = Vec::with_capacity(512);

            loop {
                let n = recv(sock, buf.as_mut_ptr(), buf.len() as i32, 0);
                if n <= 0 {
                    break;
                }
                rx_buf.extend_from_slice(&buf[..n as usize]);

                let changed_snapshot = {
                    let mut guard = reader_manager.inner.lock().unwrap();
                    if drain_nothing_frames(&mut rx_buf, &mut guard) {
                        Some(guard.snapshot())
                    } else {
                        None
                    }
                };

                if let Some(snap) = changed_snapshot {
                    broadcast_rfcomm_state(&reader_app, &snap);
                }
            }

            let disconnect_snapshot = {
                let mut guard = reader_manager.inner.lock().unwrap();
                if guard.socket_handle == Some(sock) {
                    guard.socket_handle = None;
                    guard.connected = false;
                    guard.connecting = false;
                    guard.battery = BatterySnapshot::default();
                    guard.anc_lock_until = None;
                    guard.bump_rev();
                    Some(guard.snapshot())
                } else {
                    None
                }
            };
            if let Some(snap) = disconnect_snapshot {
                broadcast_rfcomm_state(&reader_app, &snap);
            }
            let _ = closesocket(sock);
        });

        // 2. Paced initial telemetry handshake + periodic low-overhead battery poll (every 20s)
        let poller_manager = manager.clone();
        let poller_app = app.clone();
        let poller_addr = address_str;
        thread::spawn(move || {
            let send_cmd = |cmd_id: u16| -> bool {
                let frame = {
                    let mut guard = poller_manager.inner.lock().unwrap();
                    if guard.socket_handle != Some(sock) || !guard.connected {
                        return false;
                    }
                    let seq = guard.tx_sequence;
                    guard.tx_sequence = guard.tx_sequence.wrapping_add(1);
                    build_nothing_packet(cmd_id, &[], seq)
                };
                send_windows_rfcomm_raw(sock, &frame).is_ok()
            };

            // Give the RFCOMM link a brief moment to settle, then space queries so CMF/Nothing firmware replies cleanly
            thread::sleep(Duration::from_millis(80));
            if !send_cmd(0xC007) {
                return;
            }
            thread::sleep(Duration::from_millis(100));
            let _ = send_cmd(0xC01E);
            thread::sleep(Duration::from_millis(100));
            let _ = send_cmd(0xC042);
            thread::sleep(Duration::from_millis(100));
            let _ = send_cmd(0xC01F);
            thread::sleep(Duration::from_millis(100));
            let _ = send_cmd(0xC004);
            thread::sleep(Duration::from_millis(100));
            let _ = send_cmd(0xC040);
            thread::sleep(Duration::from_millis(100));
            let _ = send_cmd(0xC051);
            thread::sleep(Duration::from_millis(100));
            let _ = send_cmd(0xC04F);
            thread::sleep(Duration::from_millis(250));
            // Follow-up battery query in case buds were still finalizing RFCOMM session on the first packet
            let _ = send_cmd(0xC007);

            // Periodic battery poll every 20s (wakes in 1s chunks so thread exits immediately on disconnect)
            let mut elapsed_secs = 0u32;
            loop {
                thread::sleep(Duration::from_secs(1));
                let still_active = {
                    let guard = poller_manager.inner.lock().unwrap();
                    guard.socket_handle == Some(sock) && guard.connected
                };
                if !still_active {
                    break;
                }

                elapsed_secs += 1;
                if elapsed_secs >= 20 {
                    elapsed_secs = 0;
                    if !send_cmd(0xC007) {
                        break;
                    }
                    // Refresh OS Bluetooth battery fallback too
                    if let Some(sys_pct) = read_windows_bluetooth_battery(&poller_addr) {
                        let snap_opt = {
                            let mut guard = poller_manager.inner.lock().unwrap();
                            if guard.battery.system_level != Some(sys_pct) {
                                guard.battery.system_level = Some(sys_pct);
                                if !guard.battery.has_rfcomm_data() {
                                    guard.battery.source = Some("windows_bt".to_string());
                                }
                                guard.bump_rev();
                                Some(guard.snapshot())
                            } else {
                                None
                            }
                        };
                        if let Some(snap) = snap_opt {
                            broadcast_rfcomm_state(&poller_app, &snap);
                        }
                    }
                }
            }
        });

        Ok(channel_label)
    }
}

#[cfg(not(target_os = "windows"))]
fn connect_windows_rfcomm(
    _app: AppHandle,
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

            // Immediately push latest canonical state & trigger a fresh battery query for the tray flyout
            let manager = app.state::<RfcommManager>().inner().clone();
            let snap = {
                let guard = manager.inner.lock().unwrap();
                guard.snapshot()
            };
            let _ = app.emit(RFCOMM_STATE_EVENT, &snap);

            let app_clone = app.clone();
            tauri::async_runtime::spawn_blocking(move || {
                request_battery_query_now(&manager, &app_clone);
            });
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
    app: AppHandle,
    state: State<'_, RfcommManager>,
    address: String,
    name: String,
) -> Result<String, String> {
    let mgr = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || connect_windows_rfcomm(app, mgr, address, name))
        .await
        .map_err(|e| format!("Bluetooth task error: {}", e))?
}

#[tauri::command]
fn rfcomm_disconnect(app: AppHandle, state: State<'_, RfcommManager>) {
    let snapshot = {
        let mut guard = state.inner.lock().unwrap();
        #[cfg(target_os = "windows")]
        if let Some(sock) = guard.socket_handle.take() {
            close_windows_socket(sock);
        }
        guard.connected = false;
        guard.connecting = false;
        guard.address = None;
        guard.name = None;
        guard.channel = None;
        guard.reset_telemetry();
        guard.bump_rev();
        guard.snapshot()
    };
    broadcast_rfcomm_state(&app, &snapshot);
}

#[tauri::command]
fn rfcomm_set_anc(
    app: AppHandle,
    state: State<'_, RfcommManager>,
    mode: String,
    intensity: String,
) -> Result<NativeRfcommState, String> {
    let norm_mode = match mode.as_str() {
        "anc" => "anc",
        "transparency" => "transparency",
        "off" => "off",
        _ => return Err(format!("Unsupported ANC mode: {}", mode)),
    };
    let norm_intensity = match intensity.as_str() {
        "high" => "high",
        "mid" => "mid",
        "low" => "low",
        "adaptive" => "adaptive",
        _ => "high",
    };

    let mode_byte: u8 = match norm_mode {
        "off" => 0x05,
        "transparency" => 0x07,
        "anc" => match norm_intensity {
            "high" => 0x01,
            "mid" => 0x02,
            "low" => 0x03,
            "adaptive" => 0x04,
            _ => 0x01,
        },
        _ => 0x05,
    };

    let (sock_opt, frame, sent_rev, snapshot) = {
        let mut guard = state.inner.lock().unwrap();
        guard.anc_mode = Some(norm_mode.to_string());
        guard.anc_intensity = Some(norm_intensity.to_string());
        guard.anc_lock_until = Some(Instant::now() + Duration::from_millis(650));
        guard.bump_rev();
        let rev = guard.state_rev;

        let seq = guard.tx_sequence;
        guard.tx_sequence = guard.tx_sequence.wrapping_add(1);
        let frame = build_nothing_packet(0xF00F, &[0x01, mode_byte, 0x00], seq);

        #[cfg(target_os = "windows")]
        let sock_opt = guard.socket_handle;
        #[cfg(not(target_os = "windows"))]
        let sock_opt: Option<usize> = None;

        (sock_opt, frame, rev, guard.snapshot())
    };

    // Immediately broadcast canonical ANC state to BOTH main & tray-flyout so UIs stay 100% in sync
    broadcast_rfcomm_state(&app, &snapshot);

    #[cfg(target_os = "windows")]
    {
        let sock = sock_opt.ok_or_else(|| "RFCOMM socket is not connected.".to_string())?;
        send_windows_rfcomm_raw(sock, &frame)?;

        // Schedule a single non-colliding hardware ANC readback after DSP settle time
        let manager = state.inner().clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(750));
            let query_frame = {
                let mut guard = manager.inner.lock().unwrap();
                if guard.socket_handle != Some(sock)
                    || !guard.connected
                    || guard.state_rev != sent_rev
                {
                    return;
                }
                let seq = guard.tx_sequence;
                guard.tx_sequence = guard.tx_sequence.wrapping_add(1);
                build_nothing_packet(0xC01E, &[], seq)
            };
            let _ = send_windows_rfcomm_raw(sock, &query_frame);
        });

        Ok(snapshot)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (sock_opt, frame, sent_rev);
        Ok(snapshot)
    }
}

#[tauri::command]
fn rfcomm_send(
    app: AppHandle,
    state: State<'_, RfcommManager>,
    mut bytes: Vec<u8>,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let (sock, updated_snapshot) = {
            let mut guard = state.inner.lock().unwrap();
            let sock = guard
                .socket_handle
                .ok_or_else(|| "RFCOMM socket is not connected.".to_string())?;

            let mut state_changed = false;

            // Stamp canonical monotonic sequence & fresh CRC16-MODBUS so main & tray-flyout never collide
            if bytes.len() >= 10 && bytes[0] == 0x55 && bytes[1] == 0x60 {
                let seq = guard.tx_sequence;
                guard.tx_sequence = guard.tx_sequence.wrapping_add(1);
                bytes[7] = seq;
                let body_len = bytes.len() - 2;
                let crc = compute_crc16_modbus(&bytes[..body_len]);
                bytes[body_len] = (crc & 0xFF) as u8;
                bytes[body_len + 1] = ((crc >> 8) & 0xFF) as u8;

                let cmd_le = (bytes[3] as u16) | ((bytes[4] as u16) << 8);
                let payload_len = bytes[5] as usize;
                if bytes.len() >= 8 + payload_len {
                    let payload = &bytes[8..(8 + payload_len)];
                    match cmd_le {
                        0xF01F if !payload.is_empty() => {
                            let preset = match payload[0] {
                                0x00 => Some("balanced"),
                                0x01 => Some("voice"),
                                0x02 => Some("more_treble"),
                                0x03 => Some("more_bass"),
                                0x05 => Some("custom"),
                                _ => None,
                            };
                            if let Some(p) = preset {
                                guard.eq_preset = Some(p.to_string());
                                state_changed = true;
                            }
                        }
                        0xF051 if payload.len() >= 2 => {
                            guard.bass_enhance = Some(payload[0] == 0x01);
                            guard.bass_enhance_level = Some((payload[1] / 2).clamp(1, 5));
                            state_changed = true;
                        }
                        0xF04F if !payload.is_empty() => {
                            guard.spatial_audio = Some(payload[0] == 0x01);
                            state_changed = true;
                        }
                        0xF004 if payload.len() >= 3 => {
                            guard.in_ear_detection = Some(payload[2] == 0x01);
                            state_changed = true;
                        }
                        0xF040 if !payload.is_empty() => {
                            guard.low_latency = Some(payload[0] == 0x01);
                            state_changed = true;
                        }
                        _ => {}
                    }
                }
            }

            let snap = if state_changed {
                guard.bump_rev();
                Some(guard.snapshot())
            } else {
                None
            };
            (sock, snap)
        };

        if let Some(snap) = updated_snapshot {
            broadcast_rfcomm_state(&app, &snap);
        }
        send_windows_rfcomm_raw(sock, &bytes)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, state, &mut bytes);
        Err("Native RFCOMM send is only available on Windows.".to_string())
    }
}

#[tauri::command]
fn rfcomm_refresh_battery(app: AppHandle, state: State<'_, RfcommManager>) {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        request_battery_query_now(&manager, &app);
    });
}

#[tauri::command]
fn rfcomm_poll_state(state: State<'_, RfcommManager>) -> NativeRfcommState {
    let guard = state.inner.lock().unwrap();
    guard.snapshot()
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

#[cfg(target_os = "windows")]
mod win_startup {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    const HKEY_CURRENT_USER: isize = 0x8000_0001_u32 as i32 as isize;
    const KEY_QUERY_VALUE: u32 = 0x0001;
    const KEY_SET_VALUE: u32 = 0x0002;
    const REG_SZ: u32 = 1;
    const ERROR_SUCCESS: i32 = 0;
    const ERROR_FILE_NOT_FOUND: i32 = 2;

    const RUN_SUBKEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const VALUE_NAME: &str = "Nothing X";

    #[link(name = "advapi32")]
    extern "system" {
        fn RegOpenKeyExW(
            hkey: isize,
            lp_sub_key: *const u16,
            ul_options: u32,
            sam_desired: u32,
            phk_result: *mut isize,
        ) -> i32;
        fn RegQueryValueExW(
            hkey: isize,
            lp_value_name: *const u16,
            lp_reserved: *mut u32,
            lp_type: *mut u32,
            lp_data: *mut u8,
            lpcb_data: *mut u32,
        ) -> i32;
        fn RegSetValueExW(
            hkey: isize,
            lp_value_name: *const u16,
            reserved: u32,
            dw_type: u32,
            lp_data: *const u8,
            cb_data: u32,
        ) -> i32;
        fn RegDeleteValueW(hkey: isize, lp_value_name: *const u16) -> i32;
        fn RegCloseKey(hkey: isize) -> i32;
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    pub fn is_enabled() -> bool {
        let subkey = to_wide_null(RUN_SUBKEY);
        let name = to_wide_null(VALUE_NAME);
        unsafe {
            let mut hkey: isize = 0;
            if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_QUERY_VALUE, &mut hkey)
                != ERROR_SUCCESS
            {
                return false;
            }
            let mut value_type: u32 = 0;
            let mut data_len: u32 = 0;
            let status = RegQueryValueExW(
                hkey,
                name.as_ptr(),
                ptr::null_mut(),
                &mut value_type,
                ptr::null_mut(),
                &mut data_len,
            );
            let _ = RegCloseKey(hkey);
            status == ERROR_SUCCESS && data_len > 0
        }
    }

    pub fn set_enabled(enabled: bool) -> Result<bool, String> {
        let subkey = to_wide_null(RUN_SUBKEY);
        let name = to_wide_null(VALUE_NAME);
        unsafe {
            let mut hkey: isize = 0;
            let open_res = RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                0,
                KEY_SET_VALUE | KEY_QUERY_VALUE,
                &mut hkey,
            );
            if open_res != ERROR_SUCCESS {
                return Err(format!(
                    "Could not open Windows startup registry key (error {})",
                    open_res
                ));
            }

            let result = if enabled {
                let exe_path = std::env::current_exe()
                    .map_err(|e| format!("Could not resolve executable path: {}", e))?;
                let cmd = format!("\"{}\" --autostart", exe_path.display());
                let wide_cmd = to_wide_null(&cmd);
                let byte_len = (wide_cmd.len() * std::mem::size_of::<u16>()) as u32;
                let set_res = RegSetValueExW(
                    hkey,
                    name.as_ptr(),
                    0,
                    REG_SZ,
                    wide_cmd.as_ptr() as *const u8,
                    byte_len,
                );
                if set_res == ERROR_SUCCESS {
                    Ok(true)
                } else {
                    Err(format!(
                        "Could not write Windows startup entry (error {})",
                        set_res
                    ))
                }
            } else {
                let del_res = RegDeleteValueW(hkey, name.as_ptr());
                if del_res == ERROR_SUCCESS || del_res == ERROR_FILE_NOT_FOUND {
                    Ok(false)
                } else {
                    Err(format!(
                        "Could not remove Windows startup entry (error {})",
                        del_res
                    ))
                }
            };

            let _ = RegCloseKey(hkey);
            result
        }
    }
}

#[tauri::command]
fn get_windows_startup() -> bool {
    #[cfg(target_os = "windows")]
    {
        win_startup::is_enabled()
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

#[tauri::command]
fn set_windows_startup(enabled: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        win_startup::set_enabled(enabled)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(enabled)
    }
}

#[tauri::command]
fn set_close_to_tray(state: State<'_, AppBehaviorState>, enabled: bool) {
    state.close_to_tray.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(RfcommManager::default())
        .manage(AppBehaviorState::default())
        .invoke_handler(tauri::generate_handler![
            list_windows_bluetooth_devices,
            rfcomm_connect,
            rfcomm_disconnect,
            rfcomm_set_anc,
            rfcomm_send,
            rfcomm_refresh_battery,
            rfcomm_poll_state,
            open_main_window,
            hide_main_window,
            toggle_tray_flyout,
            hide_tray_flyout,
            get_windows_startup,
            set_windows_startup,
            set_close_to_tray,
            quit_app
        ])
        .setup(|app| {
            // If launched automatically at Windows sign-in (--autostart), start silently in the system tray
            if std::env::args().any(|arg| arg == "--autostart") {
                if let Some(main) = app.get_webview_window("main") {
                    let _ = main.hide();
                }
            }

            let quick_item =
                MenuItem::with_id(app, "quick", "Quick Controls", true, None::<&str>)?;
            let open_item =
                MenuItem::with_id(app, "open", "Open Nothing X", true, None::<&str>)?;
            let quit_item =
                MenuItem::with_id(app, "quit", "Quit Nothing X", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&quick_item, &open_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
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
                    let keep_in_tray = window
                        .app_handle()
                        .state::<AppBehaviorState>()
                        .close_to_tray
                        .load(Ordering::Relaxed);
                    if keep_in_tray {
                        let _ = window.hide();
                        api.prevent_close();
                    } else {
                        window.app_handle().exit(0);
                    }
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
