//! `cargo run -- <store> [port]` serves `desktop/ui` at http://127.0.0.1:<port>/ (default 1420)
//! with a stand-in for Tauri's `invoke` and `listen`, backed by the real core and the same
//! dispatch as the app. For checking the window on any OS, by hand or with `snap.mjs`.
//! Use a store in a temporary folder, never the real one.

#[path = "../../src-tauri/src/dispatch.rs"]
mod dispatch;
#[path = "../../src-tauri/src/settings.rs"]
#[allow(dead_code)]
mod settings;

use std::path::{Path, PathBuf};

use laneboard_core::{ImportMode, ProjectStore};
use serde_json::{Map, Value, json};
use tiny_http::{Header, Method, Response, Server};

const MOCK: &str = r#"
window.__TAURI__ = {
  core: {
    invoke: async (command, args = {}) => {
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
  dialog: {
    save: async (options) => prompt("Save to", "/tmp/" + (options?.defaultPath ?? "export.json")),
    open: async () => prompt("Open", "/tmp/export.json"),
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
    let server = Server::http(format!("127.0.0.1:{port}")).expect("bind");
    println!("http://127.0.0.1:{port}/  store {store_path}");

    for mut request in server.incoming_requests() {
        let url = request.url().split('?').next().unwrap_or("/").to_string();
        if *request.method() == Method::Post && url.starts_with("/invoke/") {
            let mut body = String::new();
            let _ = request.as_reader().read_to_string(&mut body);
            let args: Map<String, Value> = serde_json::from_str(&body).unwrap_or_default();
            let reply = match invoke(&store, &settings, &store_path, &url["/invoke/".len()..], args) {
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

fn invoke(
    store: &ProjectStore,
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
        "store_info" => Ok(json!({ "path": store_path, "version": "preview", "exe": "C:\\Tools\\Laneboard.exe" })),
        "__data_version" => dispatch::reply(store.data_version()),
        "export_to_file" => {
            let json = match args.get("projectId").and_then(Value::as_str) {
                Some(id) => store.export_project_json(id.to_string()),
                None => store.export_json(),
            }
            .map_err(|error| error.to_string())?;
            std::fs::write(text("path"), json).map(|_| Value::Null).map_err(|error| error.to_string())
        }
        "import_from_file" => {
            let json = std::fs::read_to_string(text("path")).map_err(|error| error.to_string())?;
            let mode = if text("mode") == "replace" { ImportMode::Replace } else { ImportMode::Merge };
            dispatch::reply(store.import_json(json, mode))
        }
        "open_link" | "open_backups_folder" => Ok(Value::Null),
        "get_settings" => serde_json::to_value(settings.get()).map_err(|error| error.to_string()),
        "set_settings" => {
            let new = serde_json::from_value(args.get("settings").cloned().unwrap_or_default())
                .map_err(|error| error.to_string())?;
            serde_json::to_value(settings.set(new)?).map_err(|error| error.to_string())
        }
        _ => Err(format!("Unknown command {command}")),
    }
}
