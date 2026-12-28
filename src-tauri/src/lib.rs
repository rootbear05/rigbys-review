// Rigby's Review desktop backend: file access for the reference library, atomic database saves,
// OS-keychain secrets and the Spotify loopback sign-in. No network calls are made from here
// except the one-shot local listener on 127.0.0.1 used to receive the Spotify redirect.
use serde::Serialize;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, UNIX_EPOCH};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const DB_FILE: &str = "studyverse.db";
const KEYRING_SERVICE: &str = "studyverse";

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn raw_body(request: &Request) -> Result<Vec<u8>, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        _ => Err("expected raw bytes".into()),
    }
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

// ---------- app data ----------
#[tauri::command]
fn app_data_dir(app: AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.to_string_lossy().into_owned())
}

/// Atomic save: write a temp file, keep the previous file as .bak, then rename into place.
#[tauri::command]
fn save_db(app: AppHandle, request: Request) -> Result<(), String> {
    let bytes = raw_body(&request)?;
    if bytes.len() < 100 || &bytes[..15] != b"SQLite format 3" {
        return Err("refusing to save: not a SQLite database".into());
    }
    let dir = data_dir(&app)?;
    let target = dir.join(DB_FILE);
    let tmp = dir.join(format!("{DB_FILE}.tmp"));
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(&bytes).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    if target.exists() {
        let _ = fs::copy(&target, dir.join(format!("{DB_FILE}.bak")));
    }
    fs::rename(&tmp, &target).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_db(app: AppHandle) -> Result<Response, String> {
    let dir = data_dir(&app)?;
    let target = dir.join(DB_FILE);
    let bak = dir.join(format!("{DB_FILE}.bak"));
    let read_valid = |p: &Path| -> Option<Vec<u8>> {
        let b = fs::read(p).ok()?;
        (b.len() >= 100 && &b[..15] == b"SQLite format 3").then_some(b)
    };
    // fall back to the backup copy if the main file is missing or damaged
    let bytes = read_valid(&target).or_else(|| read_valid(&bak)).unwrap_or_default();
    Ok(Response::new(bytes))
}

// ---------- secrets (OS credential store) ----------
#[tauri::command]
fn get_secret(key: String) -> Result<Option<String>, String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn set_secret(key: String, value: Option<String>) -> Result<(), String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, &key).map_err(|e| e.to_string())?;
    match value {
        Some(v) => entry.set_password(&v).map_err(|e| e.to_string()),
        None => match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        },
    }
}

// ---------- files ----------
#[derive(Serialize)]
struct ScannedFile {
    path: String,
    name: String,
    ext: String,
    size: u64,
    mtime: f64,
    rel: String,
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<ScannedFile>, depth: usize) {
    if depth > 12 || out.len() > 20_000 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            walk(root, &path, out, depth + 1);
        } else if meta.is_file() {
            let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as f64)
                .unwrap_or(0.0);
            let rel = path
                .strip_prefix(root)
                .map(|r| r.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| name.clone());
            out.push(ScannedFile { path: path.to_string_lossy().into_owned(), name, ext, size: meta.len(), mtime, rel });
        }
    }
}

/// Lists the files of a folder. A missing folder is only created inside the app's own data folder: a folder the
/// student picked may be on a drive that is not connected right now.
#[tauri::command]
fn scan_dir(app: AppHandle, root: String) -> Result<Vec<ScannedFile>, String> {
    let root = PathBuf::from(root);
    if !root.is_dir() {
        if !root.starts_with(data_dir(&app)?) {
            return Err(format!("The folder {} was not found.", root.display()));
        }
        fs::create_dir_all(&root).map_err(|e| format!("cannot create {}: {e}", root.display()))?;
    }
    let mut out = Vec::new();
    walk(&root, &root, &mut out, 0);
    Ok(out)
}

#[tauri::command]
fn read_file_bytes(path: String) -> Result<Response, String> {
    fs::read(&path).map(Response::new).map_err(|e| format!("{path}: {e}"))
}

/// Writes bytes to a path the user picked in a save dialog (path in the x-path header).
#[tauri::command]
fn write_file_bytes(request: Request) -> Result<(), String> {
    let bytes = raw_body(&request)?;
    let path = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or("missing x-path header")?;
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&p, bytes).map_err(|e| format!("{path}: {e}"))
}

#[tauri::command]
fn path_exists(path: String) -> bool {
    Path::new(&path).exists()
}

/// Deletes a copy the app made itself: an added file (materials/imports) or a backup. Nothing else can be deleted.
#[tauri::command]
fn remove_own_file(app: AppHandle, path: String) -> Result<bool, String> {
    let dir = data_dir(&app)?;
    let Ok(real) = PathBuf::from(&path).canonicalize() else {
        return Ok(false); // already gone
    };
    let own = ["materials/imports", "backups"]
        .iter()
        .filter_map(|sub| dir.join(sub).canonicalize().ok())
        .any(|root| real.starts_with(&root) && real != root);
    if !own || !real.is_file() {
        return Err("Only the app's own copies can be removed.".into());
    }
    fs::remove_file(&real).map(|_| true).map_err(|e| format!("{path}: {e}"))
}

// ---------- Spotify loopback sign-in ----------
/// Opens the Spotify consent page in the system browser and waits (up to 5 minutes) for the
/// redirect to http://127.0.0.1:<port>/callback. Returns the full callback URL. The PKCE verifier
/// stays in the frontend, so the code alone is useless to anyone else.
#[tauri::command]
async fn spotify_loopback_auth(app: AppHandle, auth_url: String, port: u16) -> Result<String, String> {
    if !auth_url.starts_with("https://accounts.spotify.com/") {
        return Err("unexpected sign-in URL".into());
    }
    let listener = TcpListener::bind(("127.0.0.1", port)).map_err(|e| format!("port {port} is busy: {e}"))?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    app.opener().open_url(&auth_url, None::<&str>).map_err(|e| e.to_string())?;

    tauri::async_runtime::spawn_blocking(move || {
        let deadline = Instant::now() + Duration::from_secs(300);
        loop {
            if Instant::now() > deadline {
                return Err("Spotify sign-in timed out.".to_string());
            }
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let mut buf = [0u8; 8192];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let target = req.lines().next().and_then(|l| l.split_whitespace().nth(1)).unwrap_or("").to_string();
                    if !target.starts_with("/callback") {
                        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                        continue;
                    }
                    let ok = !target.contains("error=");
                    let body = format!(
                        "<!doctype html><meta charset=utf-8><title>Rigby's Review</title><body style=\"font:16px system-ui;background:#F5F1E6;color:#354936;display:grid;place-items:center;height:90vh\"><div style=\"text-align:center\"><h2>{}</h2><p>You can close this tab and return to Rigby's Review.</p></div>",
                        if ok { "Spotify connected" } else { "Spotify sign-in was cancelled" }
                    );
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    return Ok(format!("http://127.0.0.1:{port}{target}"));
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(150)),
                Err(e) => return Err(e.to_string()),
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // The app's own folders: the watched folder, copies of added files, music and backups (existing files are never touched).
            if let Ok(dir) = app.path().app_data_dir() {
                for sub in ["materials/references", "materials/imports", "materials/music", "backups"] {
                    let _ = fs::create_dir_all(dir.join(sub));
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_data_dir,
            save_db,
            load_db,
            get_secret,
            set_secret,
            scan_dir,
            read_file_bytes,
            write_file_bytes,
            path_exists,
            remove_own_file,
            spotify_loopback_auth
        ])
        .run(tauri::generate_context!())
        .expect("error while running Rigby's Review");
}
