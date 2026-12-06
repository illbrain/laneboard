//! The `laneboard` command: read and change Laneboard work items from a shell or an agent.
//! `Laneboard.exe` calls [`run`] when started with arguments (`Laneboard.exe mcp`);
//! `src/bin/laneboard.rs` is the same command for `cargo run` and tests.

use std::io::{BufRead, Write};
use std::path::PathBuf;

use serde_json::Value;

use crate::ProjectStore;
use crate::agent::{self, Command};

/// Runs one command line (the arguments after the program name) and returns its exit status.
pub fn run(mut args: Vec<String>) -> i32 {
    let store_path = take_store_option(&mut args).or_else(store_from_environment).unwrap_or_else(default_store);

    let command = match agent::parse_command(&args) {
        Ok(command) => command,
        Err(error) => return fail(&error.to_string()),
    };
    match command {
        Command::Help => {
            println!("{}", agent::guide());
            return 0;
        }
        Command::Refused(message) => return fail(&message),
        _ => {}
    }
    // The app creates the store; an agent pointed at a missing file is most likely a typo.
    if !std::path::Path::new(&store_path).exists() {
        return fail(&format!("No Laneboard data at {store_path}. Open the app once, or pass --store <path>."));
    }
    let store = match ProjectStore::open(store_path) {
        Ok(store) => store,
        Err(error) => return fail(&error.to_string()),
    };
    match command {
        Command::Mcp => serve_mcp(&store),
        Command::Tool(tool, arguments) => match agent::call(&store, tool, &arguments) {
            Ok(value) => {
                println!("{}", serde_json::to_string_pretty(&value).unwrap_or_default());
                0
            }
            Err(error) => fail(&error.to_string()),
        },
        Command::Help | Command::Refused(_) => 0,
    }
}

/// MCP over stdio: one JSON-RPC message per line in, one per line out.
fn serve_mcp(store: &std::sync::Arc<ProjectStore>) -> i32 {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let answer = match serde_json::from_str::<Value>(&line) {
            Ok(message) => agent::handle_mcp(store, &message),
            Err(error) => Some(serde_json::json!({
                "jsonrpc": "2.0", "id": null,
                "error": { "code": -32700, "message": format!("Parse error: {error}") }
            })),
        };
        if let Some(answer) = answer
            && writeln!(stdout, "{answer}").and_then(|_| stdout.flush()).is_err()
        {
            break;
        }
    }
    0
}

fn take_store_option(args: &mut Vec<String>) -> Option<String> {
    let index = args.iter().position(|arg| arg == "--store")?;
    args.remove(index);
    (index < args.len()).then(|| args.remove(index))
}

fn default_store() -> String {
    let path = default_store_path();
    // Data kept under the app's previous name comes along the first time.
    let _ = crate::previous::adopt_data(&path);
    path.to_string_lossy().into_owned()
}

/// The store named by `LANEBOARD_STORE`, or by `OPENBOARD_STORE` from before the app was renamed.
pub fn store_from_environment() -> Option<String> {
    ["LANEBOARD_STORE", "OPENBOARD_STORE"]
        .iter()
        .find_map(|name| std::env::var(name).ok().filter(|path| !path.is_empty()))
}

/// Where the app keeps its data unless told otherwise (`--store`, `LANEBOARD_STORE`):
/// `~/Library/Application Support/Laneboard/` on macOS, `%APPDATA%\Laneboard\` on Windows, and
/// `$XDG_DATA_HOME/Laneboard/` (or `~/.local/share/Laneboard/`) elsewhere.
pub fn default_store_path() -> PathBuf {
    data_folder(&|name| std::env::var_os(name).filter(|value| !value.is_empty()).map(PathBuf::from))
        .join("Laneboard")
        .join("Laneboard.sqlite")
}

/// The folder that holds per-user app data, from the environment `var` reads.
fn data_folder(var: &dyn Fn(&str) -> Option<PathBuf>) -> PathBuf {
    let home = || var("HOME").or_else(|| var("USERPROFILE")).unwrap_or_default();
    if cfg!(target_os = "macos") {
        home().join("Library/Application Support")
    } else if cfg!(windows) {
        var("APPDATA").unwrap_or_else(|| home().join("AppData").join("Roaming"))
    } else {
        var("XDG_DATA_HOME").unwrap_or_else(|| home().join(".local/share"))
    }
}

fn fail(message: &str) -> i32 {
    eprintln!("laneboard: {message}");
    1
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<PathBuf> {
        let pairs: Vec<(String, PathBuf)> =
            pairs.iter().map(|(name, value)| (name.to_string(), PathBuf::from(value))).collect();
        move |name| pairs.iter().find(|(key, _)| key == name).map(|(_, value)| value.clone())
    }

    #[test]
    fn data_folder_follows_the_platform() {
        let folder = data_folder(&env(&[
            ("HOME", "/home/me"),
            ("APPDATA", "C:\\Users\\me\\AppData\\Roaming"),
            ("XDG_DATA_HOME", "/data"),
        ]));
        if cfg!(target_os = "macos") {
            assert_eq!(folder, PathBuf::from("/home/me/Library/Application Support"));
        } else if cfg!(windows) {
            assert_eq!(folder, PathBuf::from("C:\\Users\\me\\AppData\\Roaming"));
        } else {
            assert_eq!(folder, PathBuf::from("/data"));
        }
    }

    #[test]
    fn data_folder_falls_back_to_the_home_folder() {
        let folder = data_folder(&env(&[("USERPROFILE", "/home/me")]));
        if cfg!(target_os = "macos") {
            assert_eq!(folder, PathBuf::from("/home/me/Library/Application Support"));
        } else if cfg!(windows) {
            assert_eq!(folder, PathBuf::from("/home/me").join("AppData").join("Roaming"));
        } else {
            assert_eq!(folder, PathBuf::from("/home/me/.local/share"));
        }
    }
}
