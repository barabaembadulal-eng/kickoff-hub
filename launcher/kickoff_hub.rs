#![windows_subsystem = "windows"]

use std::env;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const CREATE_NO_WINDOW: u32 = 0x08000000;
const APP_PORT: u16 = 43120;

// Embedded self-contained payload (signed node.exe + minified daemon.cjs + compiled dist/)
const EMBEDDED_PAYLOAD_ZIP: &[u8] = include_bytes!("payload.zip");
const BUILD_ID: &str = include_str!("build_id.txt");

#[link(name = "user32")]
unsafe extern "system" {
    fn MessageBoxW(hwnd: *mut std::ffi::c_void, text: *const u16, caption: *const u16, utype: u32) -> i32;
}

fn show_error_dialog(msg: &str) {
    let mut text: Vec<u16> = msg.encode_utf16().collect();
    text.push(0);
    let mut caption: Vec<u16> = "Kickoff Hub".encode_utf16().collect();
    caption.push(0);
    unsafe {
        MessageBoxW(std::ptr::null_mut(), text.as_ptr(), caption.as_ptr(), 0x10);
    }
}

fn local_app_data_dir() -> PathBuf {
    if let Ok(p) = env::var("LOCALAPPDATA") {
        PathBuf::from(p).join("KickoffHub")
    } else if let Ok(p) = env::var("USERPROFILE") {
        PathBuf::from(p).join("AppData").join("Local").join("KickoffHub")
    } else {
        env::temp_dir().join("KickoffHub")
    }
}

fn is_port_alive(port: u16) -> bool {
    TcpStream::connect_timeout(
        &format!("127.0.0.1:{port}").parse().unwrap(),
        Duration::from_millis(200),
    )
    .is_ok()
}

fn http_get_ok(port: u16, path: &str) -> bool {
    let Ok(mut stream) = TcpStream::connect_timeout(
        &format!("127.0.0.1:{port}").parse().unwrap(),
        Duration::from_millis(400),
    ) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(600)));
    let req = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 64];
    match stream.read(&mut buf) {
        Ok(n) if n > 12 => {
            let head = String::from_utf8_lossy(&buf[..n]);
            head.contains("200")
        }
        _ => false,
    }
}

fn http_post_shutdown(port: u16) {
    if let Ok(mut stream) = TcpStream::connect_timeout(
        &format!("127.0.0.1:{port}").parse().unwrap(),
        Duration::from_millis(400),
    ) {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
        let req = format!(
            "POST /api/shutdown HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"
        );
        let _ = stream.write_all(req.as_bytes());
        let mut sink = [0u8; 64];
        let _ = stream.read(&mut sink);
    }
}

fn ensure_runtime_extracted(base_dir: &Path) -> Result<PathBuf, String> {
    let build_id = BUILD_ID.trim();
    let runtime_dir = base_dir.join("runtime").join(build_id);
    let ready_marker = runtime_dir.join(".ready");

    if ready_marker.exists()
        && runtime_dir.join("node.exe").exists()
        && runtime_dir.join("daemon.cjs").exists()
        && runtime_dir.join("dist").join("index.html").exists()
    {
        return Ok(runtime_dir);
    }

    fs::create_dir_all(&runtime_dir)
        .map_err(|e| format!("Failed to create Kickoff Hub runtime directory: {e}"))?;

    let tmp_zip = base_dir.join(format!("payload-{build_id}.zip"));
    fs::write(&tmp_zip, EMBEDDED_PAYLOAD_ZIP)
        .map_err(|e| format!("Failed to write embedded payload: {e}"))?;

    let tar_exe = if Path::new(r"C:\Windows\System32\tar.exe").exists() {
        r"C:\Windows\System32\tar.exe"
    } else {
        "tar.exe"
    };

    let status = Command::new(tar_exe)
        .arg("-xf")
        .arg(&tmp_zip)
        .arg("-C")
        .arg(&runtime_dir)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|e| format!("Failed to unpack runtime using Windows tar.exe: {e}"))?;

    let _ = fs::remove_file(&tmp_zip);

    if !status.success() {
        return Err("Failed to unpack embedded Kickoff Hub payload.".to_string());
    }

    // Clean up older version folders to keep disk footprint tiny
    if let Ok(entries) = fs::read_dir(base_dir.join("runtime")) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p != runtime_dir && p.is_dir() {
                let _ = fs::remove_dir_all(&p);
            }
        }
    }

    fs::write(&ready_marker, build_id)
        .map_err(|e| format!("Failed to finalize runtime marker: {e}"))?;

    Ok(runtime_dir)
}

fn find_app_browser() -> Option<PathBuf> {
    let candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ];
    for c in candidates {
        let p = PathBuf::from(c);
        if p.exists() {
            return Some(p);
        }
    }
    None
}

fn start_daemon(runtime_dir: &Path, port: u16) -> Result<Child, String> {
    let node_exe = runtime_dir.join("node.exe");
    let daemon_js = runtime_dir.join("daemon.cjs");
    let dist_dir = runtime_dir.join("dist");

    Command::new(&node_exe)
        .arg(&daemon_js)
        .current_dir(runtime_dir)
        .env("KICKOFF_DIST_DIR", &dist_dir)
        .env("KICKOFF_APP_PORT", port.to_string())
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Failed to start Kickoff Hub engine: {e}"))
}

fn wait_for_daemon(port: u16, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if http_get_ok(port, "/api/safety") {
            return true;
        }
        thread::sleep(Duration::from_millis(120));
    }
    false
}

fn run() -> Result<(), String> {
    let args: Vec<String> = env::args().collect();
    let self_check = args.iter().any(|a| a == "--self-check");
    let port = if self_check { 43129 } else { APP_PORT };

    let base_dir = local_app_data_dir();
    let runtime_dir = ensure_runtime_extracted(&base_dir)?;

    let mut owned_daemon: Option<Child> = None;
    if !is_port_alive(port) {
        let child = start_daemon(&runtime_dir, port)?;
        owned_daemon = Some(child);
        if !wait_for_daemon(port, Duration::from_secs(10)) {
            if let Some(mut c) = owned_daemon {
                let _ = c.kill();
            }
            return Err("Kickoff Hub background engine did not respond in time.".to_string());
        }
    }

    if self_check {
        let ok = http_get_ok(port, "/api/status") && http_get_ok(port, "/");
        http_post_shutdown(port);
        if let Some(mut c) = owned_daemon {
            thread::sleep(Duration::from_millis(250));
            let _ = c.kill();
            let _ = c.wait();
        }
        if !ok {
            return Err("Self-check HTTP verification failed.".to_string());
        }
        return Ok(());
    }

    let app_url = format!("http://127.0.0.1:{port}");
    let profile_dir = base_dir.join("window-profile");
    let _ = fs::create_dir_all(&profile_dir);

    if let Some(browser_exe) = find_app_browser() {
        let mut browser_cmd = Command::new(browser_exe);
        browser_cmd
            .arg(format!("--app={app_url}"))
            .arg("--window-size=1360,840")
            .arg(format!("--user-data-dir={}", profile_dir.display()))
            .arg("--no-first-run")
            .arg("--disable-features=msEdgeSidebarV2")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        if let Ok(mut win) = browser_cmd.spawn() {
            let _ = win.wait();
        }
    } else {
        // Fallback: open default browser
        let _ = Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", &app_url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
        return Ok(());
    }

    // Window closed -> cleanly shut down background engine & RLBotServer (0 MB residue)
    if let Some(mut c) = owned_daemon {
        http_post_shutdown(port);
        thread::sleep(Duration::from_millis(350));
        let _ = c.kill();
        let _ = c.wait();
    }

    Ok(())
}

fn main() {
    if let Err(err) = run() {
        let args: Vec<String> = env::args().collect();
        if args.iter().any(|a| a == "--self-check") {
            std::process::exit(1);
        }
        show_error_dialog(&err);
        std::process::exit(1);
    }
}
