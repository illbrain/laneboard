//! `cargo run -- <store> [port]` serves `desktop/ui` at http://127.0.0.1:<port>/ (default 1420)
//! with a stand-in for Tauri's `invoke` and `listen`, backed by the real core and the same
//! dispatch as the app. For checking the window on any OS, by hand or with `snap.mjs`.
//! Use a store in a temporary folder, never the real one.
//!
//! Only pages it serves itself may call it: requests from other sites (any page open in the same
//! browser) are refused, and export and import touch only files in the temporary folder.

#[path = "../../src-tauri/src/dispatch.rs"]
mod dispatch;
#[path = "../../src-tauri/src/settings.rs"]
#[allow(dead_code)]
mod settings;
// Only for its tests: the preview has no PATH to change.
#[cfg(test)]
#[path = "../../src-tauri/src/update.rs"]
#[allow(dead_code)]
mod update;
#[cfg(test)]
#[path = "../../src-tauri/src/user_path.rs"]
mod user_path;

use std::path::{Path, PathBuf};

use laneboard_core::{ImportMode, ProjectStore};
use serde_json::{Map, Value, json};
use tiny_http::{Header, Method, Response, Server};

const MOCK: &str = r#"
window.__TAURI__ = {
  core: {
    invoke: async (command, args = {}) => {
      // The app's file dialogs are Rust's; here a prompt stands in for them.
      if (command === "export_file") {
        const path = prompt("Save to (in the temporary folder)", args.suggestedName);
        if (!path) return false;
        args = { ...args, path };
      }
      if (command === "choose_import_file") {
        const path = prompt("Open (from the temporary folder)", "export.json");
        if (!path) return null;
        args = { path };
      }
      const response = await fetch("/invoke/" + command, { method: "POST", body: JSON.stringify(args) });
      const reply = await response.json();
      if ("error" in reply) throw reply.error;
      return reply.ok;
    },
  },
  event: {
    listen: async (name, handler) => {
      let last = null;
      setInterval(async () => {
        const version = await window.__TAURI__.core.invoke("__data_version");
        if (last !== null && version !== last) handler({ payload: null });
        last = version;
      }, 1000);
    },
  },
};
"#;

fn main() {
    let mut args = std::env::args().skip(1);
    let store_path = args.next().expect("usage: laneboard-preview <store> [port]");
    let port = args.next().unwrap_or_else(|| "1420".into());
    let ui = Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui");
    let store = ProjectStore::open(store_path.clone()).expect("open store");
    let folder = Path::new(&store_path).parent().map(Path::to_path_buf).unwrap_or_default();
    let settings = settings::SettingsFile::load(&folder);
    let chosen_import = std::sync::Mutex::new(None);
    let server = Server::http(format!("127.0.0.1:{port}")).expect("bind");
    println!("http://127.0.0.1:{port}/  store {store_path}");

    for mut request in server.incoming_requests() {
        let url = request.url().split('?').next().unwrap_or("/").to_string();
        if *request.method() == Method::Post && url.starts_with("/invoke/") {
            if !from_this_server(&request, &port) {
                let _ = request.respond(Response::from_string("forbidden").with_status_code(403));
                continue;
            }
            let mut body = String::new();
            let _ = request.as_reader().read_to_string(&mut body);
            let args: Map<String, Value> = serde_json::from_str(&body).unwrap_or_default();
            let reply = match invoke(&store, &chosen_import, &settings, &store_path, &url["/invoke/".len()..], args) {
                Ok(value) => json!({ "ok": value }),
                Err(error) => json!({ "error": error }),
            };
            let _ = request.respond(Response::from_string(reply.to_string()).with_header(header("application/json")));
            continue;
        }
        let file = if url == "/" { "index.html".to_string() } else { url.trim_start_matches('/').to_string() };
        let path: PathBuf = ui.join(&file);
        if file.contains("..") || !path.is_file() {
            let _ = request.respond(Response::from_string("not found").with_status_code(404));
            continue;
        }
        let mut bytes = std::fs::read(&path).unwrap_or_default();
        if file == "index.html" {
            let page = String::from_utf8_lossy(&bytes).replace("<head>", &format!("<head><script>{MOCK}</script>"));
            bytes = page.into_bytes();
        }
        let kind = match path.extension().and_then(|e| e.to_str()) {
            Some("html") => "text/html; charset=utf-8",
            Some("css") => "text/css",
            Some("js") => "text/javascript",
            Some("png") => "image/png",
            _ => "application/octet-stream",
        };
        let _ = request.respond(Response::from_data(bytes).with_header(header(kind)));
    }
}

fn header(kind: &str) -> Header {
    Header::from_bytes("Content-Type", kind).expect("header")
}

/// Whether a request comes from a page this server served: the Host is this server (no DNS
/// rebinding), and a browser's Origin, if sent, is too (no other site's page).
fn from_this_server(request: &tiny_http::Request, port: &str) -> bool {
    let ours = [format!("127.0.0.1:{port}"), format!("localhost:{port}")];
    let value = |name: &'static str| {
        request.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str().to_string())
    };
    let host_ok = value("Host").is_some_and(|host| ours.contains(&host));
    let origin_ok = value("Origin").is_none_or(|origin| ours.iter().any(|o| origin == format!("http://{o}")));
    host_ok && origin_ok
}

/// `name` as a file directly in the temporary folder: the preview reads and writes nowhere else.
fn in_temp_folder(name: &str) -> Result<PathBuf, String> {
    let file = Path::new(name).file_name().ok_or("Name a file.")?;
    Ok(std::env::temp_dir().join(file))
}

fn invoke(
    store: &ProjectStore,
    chosen_import: &std::sync::Mutex<Option<PathBuf>>,
    settings: &settings::SettingsFile,
    store_path: &str,
    command: &str,
    args: Map<String, Value>,
) -> dispatch::Reply {
    let text = |name: &str| args.get(name).and_then(Value::as_str).unwrap_or_default().to_string();
    match command {
        "store" => {
            let method = text("method");
            let inner = args.get("args").and_then(Value::as_object).cloned().unwrap_or_default();
            dispatch::call(store, &method, &dispatch::Args::new(inner))
        }
        "store_info" => Ok(
            json!({ "path": store_path, "version": "preview", "exe": "C:\\Tools\\Laneboard.exe", "mica_supported": false }),
        ),
        "__data_version" => dispatch::reply(store.data_version()),
        "export_file" => {
            let json = match args.get("projectId").and_then(Value::as_str) {
                Some(id) => store.export_project_json(id.to_string()),
                None => store.export_json(),
            }
            .map_err(|error| error.to_string())?;
            std::fs::write(in_temp_folder(&text("path"))?, json).map(|_| json!(true)).map_err(|error| error.to_string())
        }
        "choose_import_file" => {
            let path = in_temp_folder(&text("path"))?;
            *chosen_import.lock().unwrap() = Some(path.clone());
            Ok(json!(path.file_name().map(|name| name.to_string_lossy())))
        }
        "import_chosen_file" => {
            let path = chosen_import.lock().unwrap().take().ok_or("Choose a file to import first.")?;
            let json = std::fs::read_to_string(path).map_err(|error| error.to_string())?;
            let mode = if text("mode") == "replace" { ImportMode::Replace } else { ImportMode::Merge };
            dispatch::reply(store.import_json(json, mode))
        }
        // For check.mjs: starts from the test data in samples/.
        "__import_samples" => {
            let json =
                std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../../samples/sample-data.json"))
                    .map_err(|error| error.to_string())?;
            dispatch::reply(store.import_json(json, ImportMode::Replace))
        }
        "open_link" | "open_backups_folder" => Ok(Value::Null),
        // Checking by hand finds a made-up release, so the notice can be seen; at start, nothing.
        "check_for_update" => Ok(if args.get("force") == Some(&json!(true)) {
            json!({ "version": "9.9.9", "notes": "## What's new\n- Faster board\n- **Fixed** a crash", "page": "https://github.com/illbrain/laneboard/releases/latest", "can_install": false })
        } else {
            Value::Null
        }),
        "skip_update" => Ok(Value::Null),
        "install_update" => Err("The preview doesn't update itself.".into()),
        "terminal_command" => Ok(json!({ "state": "off", "folder": "C:\\Tools" })),
        "set_terminal_command" => Ok(
            json!({ "state": if args.get("on") == Some(&json!(true)) { "on" } else { "off" }, "folder": "C:\\Tools" }),
        ),
        "get_settings" => serde_json::to_value(settings.get()).map_err(|error| error.to_string()),
        "set_settings" => {
            let new = serde_json::from_value(args.get("settings").cloned().unwrap_or_default())
                .map_err(|error| error.to_string())?;
            serde_json::to_value(settings.set(new)?).map_err(|error| error.to_string())
        }
        _ => Err(format!("Unknown command {command}")),
    }
}
