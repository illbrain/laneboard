//! The `store` command's dispatch: a `ProjectStore` method by name, its arguments as JSON. Kept
//! apart from Tauri so a test server can drive the window's code in a plain browser.

use laneboard_core::ProjectStore;
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

pub type Reply = Result<Value, String>;

pub struct Args(Map<String, Value>);

impl Args {
    pub fn new(args: Map<String, Value>) -> Self {
        Self(args)
    }

    fn get<T: DeserializeOwned>(&self, name: &str) -> Result<T, String> {
        let value = self.0.get(name).cloned().unwrap_or(Value::Null);
        serde_json::from_value(value).map_err(|error| format!("Argument '{name}': {error}"))
    }
}

pub fn reply<T: Serialize>(result: Result<T, laneboard_core::CoreError>) -> Reply {
    let value = result.map_err(|error| error.to_string())?;
    serde_json::to_value(value).map_err(|error| error.to_string())
}

pub fn call(store: &ProjectStore, method: &str, a: &Args) -> Reply {
    match method {
        "projects" => reply(store.projects(a.get("include_archived")?)),
        "create_project_from" => reply(store.create_project_from(a.get("draft")?)),
        "suggest_project_key" => reply(store.suggest_project_key(a.get("name")?)),
        "update_project" => reply(store.update_project(a.get("project")?)),
        "move_project" => reply(store.move_project(a.get("id")?, a.get("index")?)),
        "set_project_archived" => reply(store.set_project_archived(a.get("id")?, a.get("archived")?)),
        "delete_project" => reply(store.delete_project(a.get("id")?)),

        "labels" => reply(store.labels(a.get("project_id")?)),
        "create_label" => reply(store.create_label(a.get("project_id")?, a.get("name")?, a.get("color")?)),
        "update_label" => reply(store.update_label(a.get("label")?)),
        "delete_label" => reply(store.delete_label(a.get("id")?)),
        "set_task_labels" => reply(store.set_task_labels(a.get("task_id")?, a.get("label_ids")?)),

        "lanes" => reply(store.lanes(a.get("project_id")?)),
        "create_lane" => reply(store.create_lane(a.get("project_id")?, a.get("name")?, a.get("status")?)),
        "rename_lane" => reply(store.rename_lane(a.get("id")?, a.get("name")?)),
        "set_lane_status" => reply(store.set_lane_status(a.get("id")?, a.get("status")?)),
        "move_lane" => reply(store.move_lane(a.get("id")?, a.get("index")?)),
        "delete_lane" => reply(store.delete_lane(a.get("id")?, a.get("move_tasks_to")?)),

        "tasks" => reply(store.tasks(a.get("project_id")?)),
        "create_task" => reply(store.create_task(a.get("lane_id")?, a.get("title")?, a.get("at_top")?)),
        "update_task" => reply(store.update_task(a.get("task")?)),
        "move_task" => reply(store.move_task(a.get("id")?, a.get("lane_id")?, a.get("index")?)),
        "set_task_status" => reply(store.set_task_status(a.get("id")?, a.get("status")?)),
        "archive_task" => reply(store.archive_task(a.get("id")?)),
        "restore_task" => reply(store.restore_task(a.get("id")?)),
        "archived_tasks" => reply(store.archived_tasks(a.get("project_id")?)),
        "delete_task" => reply(store.delete_task(a.get("id")?)),
        "task_history" => reply(store.task_history(a.get("task_id")?)),
        "search" => reply(store.search(a.get("query")?, a.get("limit")?)),

        "modules" => reply(store.modules(a.get("project_id")?)),
        "create_module" => reply(store.create_module(a.get("project_id")?, a.get("name")?, a.get("description")?)),
        "update_module" => reply(store.update_module(a.get("module")?)),
        "delete_module" => reply(store.delete_module(a.get("id")?)),

        "pins" => reply(store.pins(a.get("project_id")?)),
        "pin_item" => reply(store.pin_item(a.get("kind")?, a.get("item_id")?)),
        "unpin_item" => reply(store.unpin_item(a.get("kind")?, a.get("item_id")?)),
        "move_pin" => reply(store.move_pin(a.get("id")?, a.get("index")?)),

        "backups" => reply(store.backups()),
        "back_up_now" => reply(store.back_up_now()),
        "restore_backup" => reply(store.restore_backup(a.get("name")?)),

        _ => Err(format!("Unknown store method '{method}'.")),
    }
}
