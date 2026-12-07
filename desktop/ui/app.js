// Laneboard's window on Windows. All rules live in the Rust core; this file shows its data and
// sends every change through `store` (see src-tauri/src/commands.rs), then shows what came back.

import { escapeHtml as e, renderMarkdown } from "./markdown.js";
import { format, notesEditor } from "./notes-editor.js";
import { EMOJI, EMOJI_GROUPS } from "./emoji.js";

const tauri = window.__TAURI__;
const invoke = tauri.core.invoke;

// ---------------------------------------------------------------- store

async function api(method, args = {}) {
  try {
    return await invoke("store", { method, args });
  } catch (error) {
    toast(String(error), true);
    throw error;
  }
}

// ---------------------------------------------------------------- constants

const COLORS = {
  indigo: "#5856d6", blue: "#007aff", teal: "#30b0c7", green: "#34c759", yellow: "#ffcc00",
  orange: "#ff9500", red: "#ff3b30", pink: "#ff2d55", purple: "#af52de", gray: "#8e8e93",
};
const colorOf = (token) => COLORS[token] ?? (/^#[0-9a-f]{6}$/i.test(token ?? "") ? token : COLORS.indigo);

const STATUSES = [
  ["backlog", "Backlog"], ["todo", "To Do"], ["doing", "In Progress"], ["done", "Done"],
];
const STATUS_LABEL = Object.fromEntries(STATUSES);
const PRIORITIES = [["urgent", "Urgent"], ["high", "High"], ["medium", "Medium"], ["low", "Low"], ["none", "No priority"]];
const PRIORITY_LABEL = Object.fromEntries(PRIORITIES);
const KINDS = [["task", "Task"], ["bug", "Bug"], ["feature", "Feature"], ["improvement", "Improvement"]];
const KIND_LABEL = Object.fromEntries(KINDS);

// The Mac app stores SF Symbol names; Windows has no SF Symbols, so the common ones show as emoji.
const SYMBOL_EMOJI = {
  hammer: "🔨", globe: "🌐", house: "🏠", graduationcap: "🎓", "doc.text": "📄", doc: "📄", folder: "📁",
  star: "⭐", heart: "❤️", book: "📖", "books.vertical": "📚", cart: "🛒", briefcase: "💼", paintbrush: "🖌️",
  paintpalette: "🎨", gamecontroller: "🎮", "music.note": "🎵", camera: "📷", leaf: "🍃", airplane: "✈️",
  car: "🚗", lightbulb: "💡", flag: "🚩", bolt: "⚡", wrench: "🔧", "wrench.and.screwdriver": "🛠️", gear: "⚙️",
  gearshape: "⚙️", person: "👤", "person.2": "👥", chart: "📈", "chart.bar": "📊", calendar: "📅", envelope: "✉️",
  bubble: "💬", "bubble.left": "💬", terminal: "💻", laptopcomputer: "💻", desktopcomputer: "🖥️", sparkles: "✨",
  cube: "🧊", shippingbox: "📦", tray: "📥", archivebox: "🗃️", checklist: "✅", "list.bullet": "📋",
  dollarsign: "💲", banknote: "💵", "fork.knife": "🍴", cup: "☕", "figure.run": "🏃", dumbbell: "🏋️",
  pawprint: "🐾", tree: "🌳", sun: "☀️", moon: "🌙", cloud: "☁️", rocket: "🚀", target: "🎯", trophy: "🏆",
  ticket: "🎫", gift: "🎁", map: "🗺️", building: "🏢", "building.2": "🏢", stethoscope: "🩺", cross: "✚",
  brain: "🧠", atom: "⚛️", flask: "⚗️", puzzlepiece: "🧩", film: "🎬", mic: "🎤", headphones: "🎧", pencil: "✏️",
};

function projectIcon(project, size = 22) {
  const icon = (project?.icon ?? "").trim();
  if (icon && /[^\x00-\x7f]/.test(icon)) return `<span class="project-icon" style="width:${size}px;height:${size}px">${e(icon)}</span>`;
  const symbol = icon.replace(/\.(fill|circle|square)$/g, "").replace(/\.(fill|circle|square)$/g, "");
  const emoji = SYMBOL_EMOJI[symbol] ?? SYMBOL_EMOJI[symbol.split(".")[0]];
  if (emoji) return `<span class="project-icon" style="width:${size}px;height:${size}px">${emoji}</span>`;
  if (!icon && project) return `<span class="project-icon" style="width:${size}px;height:${size}px">📁</span>`;
  const letter = (project?.name ?? "?").trim().charAt(0).toUpperCase() || "?";
  return `<span class="project-icon letter" style="width:${size}px;height:${size}px;background:${colorOf(project?.color)}">${e(letter)}</span>`;
}

// ---------------------------------------------------------------- icons

const svg = (body, size = 16, extra = "") =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;
const ICON = {
  board: svg('<rect x="2" y="2.5" width="3.5" height="11" rx="1"/><rect x="6.25" y="2.5" width="3.5" height="7" rx="1"/><rect x="10.5" y="2.5" width="3.5" height="9" rx="1"/>'),
  list: svg('<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.6" cy="4" r=".6" fill="currentColor"/><circle cx="2.6" cy="8" r=".6" fill="currentColor"/><circle cx="2.6" cy="12" r=".6" fill="currentColor"/>'),
  module: svg('<path d="M8 1.8 13.5 4.6v6.8L8 14.2 2.5 11.4V4.6Z"/><path d="M2.5 4.6 8 7.4l5.5-2.8M8 7.4v6.8"/>'),
  label: svg('<path d="M2 2.5h5.3l6.5 6.5-4.8 4.8L2.5 7.3Z"/><circle cx="5" cy="5.5" r="1" fill="currentColor"/>'),
  archive: svg('<rect x="1.8" y="2.5" width="12.4" height="3" rx=".8"/><path d="M3 5.5v7.2c0 .5.4.8.8.8h8.4c.4 0 .8-.3.8-.8V5.5M6.5 8.5h3"/>'),
  gear: svg('<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v1.8M8 12.7v1.8M14.5 8h-1.8M3.3 8H1.5M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3M12.6 12.6l-1.3-1.3M4.7 4.7 3.4 3.4"/>'),
  plus: svg('<path d="M8 3v10M3 8h10"/>'),
  search: svg('<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/>'),
  close: svg('<path d="m4 4 8 8M12 4l-8 8"/>'),
  more: svg('<circle cx="3.5" cy="8" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/><circle cx="12.5" cy="8" r=".9" fill="currentColor"/>'),
  pin: svg('<path d="M9.5 2 14 6.5l-2 .8-2.6 2.6-.3 3L6.8 10.6 3 14.4M6.8 10.6 4.5 8.3l3-.3 2.6-2.6Z"/>'),
  projects: svg('<rect x="2" y="2" width="5" height="5" rx="1.2"/><rect x="9" y="2" width="5" height="5" rx="1.2"/><rect x="2" y="9" width="5" height="5" rx="1.2"/><rect x="9" y="9" width="5" height="5" rx="1.2"/>'),
  sidebar: svg('<rect x="1.8" y="2.5" width="12.4" height="11" rx="1.6"/><path d="M6 2.5v11"/>'),
  overview: svg('<path d="M2.5 13.5V8M6.2 13.5V4.5M9.8 13.5V7M13.5 13.5V2.5"/>'),
  chev: svg('<path d="m4.5 6 3.5 3.5L11.5 6"/>', 12, 'class="chev"'),
  calendar: svg('<rect x="2" y="3" width="12" height="11" rx="1.6"/><path d="M2 6.5h12M5 1.8v2.4M11 1.8v2.4"/>', 12),
  check: svg('<path d="m3.5 8.5 3 3 6-7"/>', 14),
};

function statusIcon(status, size = 14) {
  const s = size;
  switch (status) {
    case "backlog": return svg('<circle cx="8" cy="8" r="5.6" stroke-dasharray="2 2.1"/>', s, 'style="color:var(--text-3)"');
    case "todo": return svg('<circle cx="8" cy="8" r="5.6"/>', s, 'style="color:var(--text-2)"');
    case "doing": return svg('<circle cx="8" cy="8" r="5.6"/><path d="M8 4.4a3.6 3.6 0 0 1 0 7.2Z" fill="currentColor" stroke="none"/>', s, 'style="color:#e8a400"');
    default: return svg('<circle cx="8" cy="8" r="6.2" fill="currentColor" stroke="none"/><path d="m5.3 8.2 1.9 1.9 3.6-3.9" stroke="white" stroke-width="1.6"/>', s, 'style="color:#5e5ce6"');
  }
}
function kindIcon(kind, size = 14) {
  const color = { task: "#007aff", bug: "#ff3b30", feature: "#5856d6", improvement: "#34c759" }[kind] ?? "#007aff";
  const body = {
    task: '<rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/><path d="m5.3 8.2 1.9 1.9 3.6-3.9"/>',
    bug: '<ellipse cx="8" cy="9" rx="3.4" ry="4.3"/><path d="M8 4.7V13.3M4.6 9H2M14 9h-2.6M5 5.5 3.3 4M11 5.5 12.7 4M5 12l-1.7 1.4M11 12l1.7 1.4M6.2 4.9a1.8 1.8 0 0 1 3.6 0"/>',
    feature: '<path d="M8 2v3M8 11v3M2 8h3M11 8h3M4 4l1.8 1.8M10.2 10.2 12 12M12 4l-1.8 1.8M5.8 10.2 4 12"/>',
    improvement: '<rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/><path d="M6 10l4-4M6.5 6H10v3.5"/>',
  }[kind] ?? "";
  return svg(body, size, `style="color:${color}" title="${KIND_LABEL[kind] ?? ""}"`);
}
function priorityIcon(priority, size = 14) {
  if (priority === "urgent") {
    return svg('<rect x="2" y="2" width="12" height="12" rx="3" fill="#ff3b30" stroke="none"/><path d="M8 4.8v4" stroke="white" stroke-width="1.8"/><circle cx="8" cy="11.3" r="1" fill="white" stroke="none"/>', size);
  }
  if (priority === "none") return svg('<path d="M3 8h2M7 8h2M11 8h2" />', size, 'style="color:var(--text-3)"');
  const level = { low: 1, medium: 2, high: 3 }[priority] ?? 0;
  const bar = (i, x, h) => `<rect x="${x}" y="${13 - h}" width="2.6" height="${h}" rx=".8" fill="currentColor" stroke="none" opacity="${i < level ? 1 : 0.25}"/>`;
  return svg(bar(0, 2.2, 4) + bar(1, 6.7, 7) + bar(2, 11.2, 10), size, 'style="color:var(--text-2)"');
}

// ---------------------------------------------------------------- preferences

// Settings that only change the window: kept in its local storage, not in the data. The ones the
// Rust side needs (automatic backups, update checks) are in `settings.json`: `S.settings`.
const PREF_DEFAULTS = {
  launch: "last", // last | overview | board
  newAtTop: true,
  confirmDeletes: true,
  theme: "system", // system | light | dark
  accent: "project", // project | a color token
  density: "comfortable", // comfortable | compact
  showPins: true,
  showPlanning: true,
  showBacklog: true,
  doneDays: 0, // 0 shows every finished item
  card: { id: true, priority: true, labels: true, due: true, module: true },
};

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem("prefs") || "{}");
    return { ...PREF_DEFAULTS, ...saved, card: { ...PREF_DEFAULTS.card, ...(saved.card ?? {}) } };
  } catch {
    return structuredClone(PREF_DEFAULTS);
  }
}
const P = loadPrefs();

function setPref(key, value) {
  if (key.startsWith("card.")) P.card[key.slice(5)] = value;
  else P[key] = value;
  localStorage.setItem("prefs", JSON.stringify(P));
  render();
}

// ---------------------------------------------------------------- state

const S = {
  projects: [],
  projectId: localStorage.getItem("projectId"),
  lanes: [], tasks: [], labels: [], modules: [], pins: [], archived: [], allProjects: [],
  view: localStorage.getItem("view") || "board",
  layout: localStorage.getItem("layout") || "kanban",
  selectedId: null,
  panelTab: "details",
  filter: { label: null, module: null },
  notesView: null, // the notes editor in the task panel
  pending: null, // { id, title?, notes? } text edits not saved yet
  folded: JSON.parse(localStorage.getItem("folded") || "{}"),
  info: null,
  settings: null, // from settings.json
  terminal: null, // whether `laneboard` is on the PATH: { state, folder }
  settingsTab: localStorage.getItem("settingsTab") || "general",
  backFromSettings: "board",
};

const project = () => S.projects.find((p) => p.id === S.projectId);
const projectById = (id) => S.allProjects.find((p) => p.id === id) ?? S.projects.find((p) => p.id === id);
const laneById = (id) => S.lanes.find((l) => l.id === id);
const labelById = (id) => S.labels.find((l) => l.id === id);
const moduleById = (id) => S.modules.find((m) => m.id === id);
const taskById = (id) => S.tasks.find((t) => t.id === id) ?? S.archived.find((t) => t.id === id);
const taskKey = (task) => `${projectById(task.project_id)?.key ?? "?"}-${task.number}`;
const $ = (selector, root = document) => root.querySelector(selector);

const NOT_TYPING = new Set(["checkbox", "radio", "button", "submit", "range", "color"]);
function isTyping(target = document.activeElement) {
  if (!target) return false;
  if (target.tagName === "INPUT") return !NOT_TYPING.has(target.type);
  return target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable;
}

// ---------------------------------------------------------------- loading

async function reload() {
  const [projects, allProjects] = await Promise.all([
    api("projects", { include_archived: false }),
    api("projects", { include_archived: true }),
  ]);
  S.projects = projects;
  S.allProjects = allProjects;
  if (!projects.some((p) => p.id === S.projectId)) S.projectId = projects[0]?.id ?? null;
  await loadProject();
}

async function loadProject() {
  const id = S.projectId;
  if (!id) {
    Object.assign(S, { lanes: [], tasks: [], labels: [], modules: [], pins: [], archived: [] });
  } else {
    const [lanes, tasks, labels, modules, pins, archived] = await Promise.all([
      api("lanes", { project_id: id }),
      api("tasks", { project_id: id }),
      api("labels", { project_id: id }),
      api("modules", { project_id: id }),
      api("pins", { project_id: id }),
      api("archived_tasks", { project_id: id }),
    ]);
    if (id !== S.projectId) return; // another project was chosen meanwhile
    Object.assign(S, { lanes, tasks, labels, modules, pins, archived });
  }
  if (S.selectedId && !taskById(S.selectedId)) S.selectedId = null;
  if (S.filter.label && !labelById(S.filter.label)) S.filter.label = null;
  if (S.filter.module && !moduleById(S.filter.module)) S.filter.module = null;
  render();
}

async function openProject(id, view) {
  if (!id) return;
  await flushPending();
  if (id !== S.projectId) {
    S.projectId = id;
    S.selectedId = null;
    S.filter = { label: null, module: null };
    localStorage.setItem("projectId", id);
  }
  if (view) setView(view, false);
  await loadProject();
}

function setView(view, draw = true) {
  S.view = view;
  if (view !== "projects" && view !== "app-settings") localStorage.setItem("view", view);
  if (draw) render();
}

// ---------------------------------------------------------------- render

function render() {
  applyTheme();
  renderSidebar();
  renderPage();
  renderPanel();
}

function applyTheme() {
  const p = project();
  const root = document.documentElement.style;
  const accent = colorOf(P.accent === "project" ? p?.color : P.accent);
  const theme = p?.theme_colors?.length ? p.theme_colors : [colorOf(p?.color)];
  root.setProperty("--accent", accent);
  root.setProperty("--theme-a", theme[0]);
  root.setProperty("--theme-b", theme[1] ?? theme[0]);
  root.setProperty("--theme-c", theme[2] ?? theme[1] ?? theme[0]);
  root.setProperty("--theme-strength", String((p?.theme_intensity ?? 50) / 100));
  const sidebar = $("#sidebar");
  sidebar.classList.toggle("dark", p?.theme_mode === "dark");
  sidebar.classList.toggle("light", p?.theme_mode === "light");
  $("#app").classList.toggle("no-sidebar", localStorage.getItem("sidebar") === "hidden");
  document.body.classList.toggle("compact", P.density === "compact");
  if (document.documentElement.dataset.theme !== P.theme) {
    document.documentElement.dataset.theme = P.theme;
    // The title bar follows too; `null` hands it back to Windows.
    tauri.window?.getCurrentWindow?.().setTheme(P.theme === "system" ? null : P.theme).catch(() => {});
  }
  document.title = p ? `${p.name} – Laneboard` : "Laneboard";
}

// With Mica on (Windows 11), Rust puts the material behind the window and the page leaves its
// background see-through; elsewhere the page paints its own.
function applyBackdrop() {
  document.documentElement.classList.toggle("mica", Boolean(S.info?.mica_supported) && (S.settings?.backdrop ?? "mica") !== "none");
}

function renderSidebar() {
  const p = project();
  const page = $("#sidebar-page");
  if (!p) {
    page.innerHTML = `<div class="nav-item" data-action="new-project">${ICON.plus}<span>New Project</span></div>`;
  } else {
    const open = S.tasks.filter((t) => t.status !== "done").length;
    const nav = (view, icon, name, count = "") =>
      `<div class="nav-item${S.view === view ? " active" : ""}" data-view="${view}">${icon}<span>${name}</span><span class="count">${count}</span></div>`;
    const section = (key, title, body) => {
      if (!body) return "";
      const folded = S.folded[key];
      return `<div class="nav-section${folded ? " folded" : ""}" data-fold="${key}">${ICON.chev}${title}</div>${folded ? "" : body}`;
    };
    const pins = S.pins
      .map((pin) => {
        if (pin.kind === "task") {
          const t = taskById(pin.item_id);
          return t ? `<div class="nav-item${S.selectedId === t.id ? " active" : ""}" data-task="${e(t.id)}">${statusIcon(t.status)}<span>${e(t.title)}</span></div>` : "";
        }
        if (pin.kind === "module") {
          const m = moduleById(pin.item_id);
          return m ? `<div class="nav-item" data-module="${e(m.id)}">${ICON.module}<span>${e(m.name)}</span></div>` : "";
        }
        return "";
      })
      .join("");
    const modules = S.modules
      .map((m) => `<div class="nav-item${S.filter.module === m.id && S.view === "board" ? " active" : ""}" data-module="${e(m.id)}">${ICON.module}<span>${e(m.name)}</span><span class="count">${S.tasks.filter((t) => t.module_id === m.id && t.status !== "done").length || ""}</span></div>`)
      .join("");
    const labels = S.labels
      .map((l) => `<div class="nav-item${S.filter.label === l.id && S.view === "board" ? " active" : ""}" data-label="${e(l.id)}"><span class="dot" style="background:${colorOf(l.color)}"></span><span>${e(l.name)}</span><span class="count">${S.tasks.filter((t) => t.label_ids.includes(l.id) && t.status !== "done").length || ""}</span></div>`)
      .join("");
    page.innerHTML = `
      <div class="project-head" data-project-menu><button type="button" class="icon-button" data-action="pick-project-icon" data-opens-picker title="Change the icon">${projectIcon(p)}</button><span class="name">${e(p.name)}</span>
        <button class="btn ghost icon small" data-action="search" title="Search (Ctrl+K)">${ICON.search}</button>
        <button class="btn ghost icon small" data-action="new-task" title="New work item (Ctrl+N)">${ICON.plus}</button>
      </div>
      ${nav("overview", ICON.overview, "Overview")}
      ${nav("board", ICON.board, "Work items", open || "")}
      ${nav("modules", ICON.module, "Modules", S.modules.length || "")}
      ${nav("labels", ICON.label, "Labels", S.labels.length || "")}
      ${P.showPins ? section("pins", "Pinned", pins) : ""}
      ${P.showPlanning ? section("modules", "Modules", modules) : ""}
      ${P.showPlanning ? section("labels", "Labels", labels) : ""}
      <div style="height:10px"></div>
      ${nav("archived", ICON.archive, "Archived", S.archived.length || "")}
      ${nav("settings", ICON.gear, "Project settings")}`;
  }
  const spaces = S.projects
    .map((sp, i) => {
      const current = sp.id === S.projectId;
      const inner = current || sp.icon ? projectIcon(sp, 18) : `<span class="dot" style="background:${colorOf(sp.color)}"></span>`;
      return `<div class="space${current ? " current" : ""}" data-project="${e(sp.id)}" title="${e(sp.name)}${i < 9 ? ` (Ctrl+${i + 1})` : ""}">${inner}</div>`;
    })
    .join("");
  $("#spacebar").innerHTML = `
    <button class="btn ghost icon small" data-action="open-settings" title="Settings (Ctrl+,)">${ICON.gear}</button>
    <button class="btn ghost icon small" data-view="projects" title="All projects (Ctrl+P)">${ICON.projects}</button>
    <div class="spaces">${spaces}</div>
    <button class="btn ghost icon small" data-action="new-project" title="New project (Ctrl+Shift+N)">${ICON.plus}</button>`;
}

function renderPage() {
  const page = $("#page");
  const p = project();
  if (S.view === "projects") return renderProjects(page);
  if (S.view === "app-settings") return renderAppSettings(page);
  if (!p) {
    page.innerHTML = `<div class="empty"><div><h2>No projects yet</h2><p>Make one to start planning.</p>
      <button class="btn primary" data-action="new-project">${ICON.plus} New Project</button></div></div>`;
    return;
  }
  switch (S.view) {
    case "overview": return renderOverview(page, p);
    case "modules": return renderModules(page, p);
    case "labels": return renderLabels(page, p);
    case "archived": return renderArchived(page, p);
    case "settings": return renderSettings(page, p);
    default: return renderBoard(page, p);
  }
}

// ---------------------------------------------------------------- board and list

function visibleTasks() {
  const doneSince = P.doneDays ? Date.now() - P.doneDays * 86_400_000 : 0;
  return S.tasks.filter(
    (t) =>
      (!S.filter.label || t.label_ids.includes(S.filter.label)) &&
      (!S.filter.module || t.module_id === S.filter.module) &&
      !(doneSince && t.status === "done" && (t.completed_at ?? 0) < doneSince),
  );
}

/** The lanes the board shows: all, or all but the Backlog when Settings hides it. */
function boardLanes() {
  return S.lanes.filter((lane) => P.showBacklog || lane.status !== "backlog");
}

function dueChip(task) {
  if (!task.due_date) return "";
  const overdue = task.status !== "done" && task.due_date < today();
  return `<span class="chip${overdue ? " overdue" : ""}" title="Due ${e(task.due_date)}">${ICON.calendar}${e(shortDate(task.due_date))}</span>`;
}
function labelChips(task) {
  return task.label_ids
    .map(labelById)
    .filter(Boolean)
    .map((l) => `<span class="chip"><span class="dot" style="background:${colorOf(l.color)}"></span>${e(l.name)}</span>`)
    .join("");
}
function moduleChip(task) {
  const m = task.module_id && moduleById(task.module_id);
  return m ? `<span class="chip">${svg('<path d="M8 1.8 13.5 4.6v6.8L8 14.2 2.5 11.4V4.6Z"/>', 11)}${e(m.name)}</span>` : "";
}

function cardHtml(task) {
  const show = P.card;
  const priority = show.priority && task.priority !== "none" ? priorityIcon(task.priority, 13) : "";
  const top = show.id || priority
    ? `<div class="top">${show.id ? `${kindIcon(task.kind, 13)}<span class="id">${e(taskKey(task))}</span>` : ""}<span style="flex:1"></span>${priority}</div>`
    : "";
  const meta = `${show.due ? dueChip(task) : ""}${show.module ? moduleChip(task) : ""}${show.labels ? labelChips(task) : ""}`;
  return `<div class="card${task.id === S.selectedId ? " selected" : ""}${task.status === "done" ? " done" : ""}" draggable="true" data-task="${e(task.id)}">
    ${top}<div class="title">${e(task.title)}</div>${meta ? `<div class="meta">${meta}</div>` : ""}
  </div>`;
}

function boardHeader(p) {
  const chips = [];
  if (S.filter.module) chips.push(`<span class="filter-chip">${ICON.module}${e(moduleById(S.filter.module)?.name ?? "")}<button data-action="clear-module" title="Clear">${ICON.close}</button></span>`);
  if (S.filter.label) {
    const l = labelById(S.filter.label);
    chips.push(`<span class="filter-chip"><span class="dot" style="background:${colorOf(l?.color)}"></span>${e(l?.name ?? "")}<button data-action="clear-label" title="Clear">${ICON.close}</button></span>`);
  }
  return `<div class="page-head">
    <h1>Work items</h1>${chips.join("")}
    <button class="btn small" data-action="filter-menu">Filter</button>
    <div class="segmented" title="Kanban or List (Ctrl+Shift+L)">
      <button class="${S.layout === "kanban" ? "on" : ""}" data-layout="kanban">${ICON.board}</button>
      <button class="${S.layout === "list" ? "on" : ""}" data-layout="list">${ICON.list}</button>
    </div>
    <button class="btn primary small" data-action="new-task">${ICON.plus} New</button>
  </div>`;
}

function renderBoard(page, p) {
  const tasks = visibleTasks();
  const byLane = (lane) => tasks.filter((t) => t.lane_id === lane.id);
  if (S.layout === "list") {
    const groups = boardLanes()
      .map((lane) => {
        const rows = byLane(lane)
          .map((t) => `<div class="list-row${t.id === S.selectedId ? " selected" : ""}" data-task="${e(t.id)}">
            ${priorityIcon(t.priority)}<span class="id">${e(taskKey(t))}</span>${statusIcon(t.status)}
            <span class="title">${e(t.title)}</span><span class="meta">${dueChip(t)}${moduleChip(t)}${labelChips(t)}</span></div>`)
          .join("");
        return `<div class="list-group" data-lane="${e(lane.id)}"><div class="list-group-head">${statusIcon(lane.status)}${e(lane.name)}<span class="count" style="color:var(--text-3);font-weight:400">${byLane(lane).length}</span></div>${rows}</div>`;
      })
      .join("");
    page.innerHTML = `${boardHeader(p)}<div class="page-body" style="padding:0"><div class="list">${groups}</div></div>`;
    return;
  }
  const lanes = boardLanes()
    .map((lane) => {
      const cards = byLane(lane).map(cardHtml).join("");
      return `<div class="lane" data-lane="${e(lane.id)}">
        <div class="lane-head">${statusIcon(lane.status)}<span>${e(lane.name)}</span><span class="count">${byLane(lane).length}</span>
          <span class="spacer"></span>
          <button class="btn ghost icon small" data-action="lane-add" title="Add a work item">${ICON.plus}</button>
          <button class="btn ghost icon small" data-action="lane-menu" title="Lane">${ICON.more}</button></div>
        <div class="lane-cards">${cards}</div>
      </div>`;
    })
    .join("");
  const scroll = $(".board", page)?.scrollLeft ?? 0;
  page.innerHTML = `${boardHeader(p)}<div class="board">${lanes}
    <div style="flex:none"><button class="btn ghost small" data-action="new-lane">${ICON.plus} Lane</button></div></div>`;
  $(".board", page).scrollLeft = scroll;
}

// ---------------------------------------------------------------- other pages

function renderOverview(page, p) {
  const count = (status) => S.tasks.filter((t) => t.status === status).length;
  const soon = S.tasks
    .filter((t) => t.due_date && t.status !== "done")
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 8);
  const doing = S.tasks.filter((t) => t.status === "doing").slice(0, 8);
  const row = (t) => `<div class="row" data-task="${e(t.id)}" style="cursor:default">${statusIcon(t.status)}<span class="sub" style="width:64px">${e(taskKey(t))}</span><span class="grow">${e(t.title)}</span>${dueChip(t)}</div>`;
  const modules = S.modules
    .map((m) => {
      const all = S.tasks.filter((t) => t.module_id === m.id);
      const done = all.filter((t) => t.status === "done").length;
      return `<div class="row" data-module="${e(m.id)}">${ICON.module}<span class="grow">${e(m.name)}</span><span class="sub">${done}/${all.length}</span><div class="progress"><i style="width:${all.length ? (done / all.length) * 100 : 0}%"></i></div></div>`;
    })
    .join("");
  page.innerHTML = `<div class="page-head">${projectIcon(p)}<h1>${e(p.name)}</h1></div>
    <div class="page-body">
      <div class="section-title">Status</div>
      <div class="rows">${STATUSES.map(([s, name]) => `<div class="row">${statusIcon(s)}<span class="grow">${name}</span><span>${count(s)}</span></div>`).join("")}</div>
      ${doing.length ? `<div class="section-title">In progress</div><div class="rows">${doing.map(row).join("")}</div>` : ""}
      ${soon.length ? `<div class="section-title">Due</div><div class="rows">${soon.map(row).join("")}</div>` : ""}
      ${modules ? `<div class="section-title">Modules</div><div class="rows">${modules}</div>` : ""}
    </div>`;
}

function renderModules(page, p) {
  const rows = S.modules
    .map((m) => {
      const all = S.tasks.filter((t) => t.module_id === m.id);
      const done = all.filter((t) => t.status === "done").length;
      const pinned = S.pins.some((pin) => pin.kind === "module" && pin.item_id === m.id);
      return `<div class="row" data-module-row="${e(m.id)}">${ICON.module}
        <div class="grow"><input class="field" data-module-name value="${e(m.name)}">
          <input class="field" data-module-description value="${e(m.description)}" placeholder="Description" style="margin-top:4px"></div>
        <span class="sub">${done}/${all.length}</span><div class="progress"><i style="width:${all.length ? (done / all.length) * 100 : 0}%"></i></div>
        <button class="btn small" data-module="${e(m.id)}">Show</button>
        <button class="btn ghost icon small" data-action="pin-module" title="${pinned ? "Unpin" : "Pin"}" style="${pinned ? "color:var(--accent)" : ""}">${ICON.pin}</button>
        <button class="btn ghost icon small danger" data-action="delete-module" title="Delete">${ICON.close}</button></div>`;
    })
    .join("");
  page.innerHTML = `<div class="page-head"><h1>Modules</h1></div><div class="page-body">
    <div class="rows">${rows || `<div class="row sub">No modules yet. A module groups work items, like an epic.</div>`}</div>
    <form class="rows" data-form="new-module" style="margin-top:12px;border:0;display:flex;gap:8px">
      <input class="field" name="name" placeholder="New module" style="max-width:300px"><button class="btn">Add</button></form></div>`;
}

function renderLabels(page, p) {
  const swatches = (selected) =>
    Object.keys(COLORS).map((c) => `<span class="swatch${c === selected ? " on" : ""}" data-color="${c}" style="background:${COLORS[c]}" title="${c}"></span>`).join("");
  const rows = S.labels
    .map((l) => `<div class="row" data-label-row="${e(l.id)}"><span class="dot" style="background:${colorOf(l.color)}"></span>
      <input class="field grow" data-label-name value="${e(l.name)}" style="max-width:260px">
      <div class="swatches">${swatches(l.color)}</div>
      <span class="sub grow" style="text-align:right">${S.tasks.filter((t) => t.label_ids.includes(l.id)).length} items</span>
      <button class="btn ghost icon small danger" data-action="delete-label" title="Delete">${ICON.close}</button></div>`)
    .join("");
  page.innerHTML = `<div class="page-head"><h1>Labels</h1></div><div class="page-body">
    <div class="rows">${rows || `<div class="row sub">No labels yet.</div>`}</div>
    <form class="rows" data-form="new-label" style="margin-top:12px;border:0;display:flex;gap:8px">
      <input class="field" name="name" placeholder="New label" style="max-width:300px"><button class="btn">Add</button></form></div>`;
}

function renderArchived(page, p) {
  const rows = S.archived
    .map((t) => `<div class="row" data-task-row="${e(t.id)}">${statusIcon(t.status)}<span class="sub" style="width:64px">${e(taskKey(t))}</span>
      <span class="grow">${e(t.title)}</span><span class="sub">${t.archived_at ? e(dateTime(t.archived_at)) : ""}</span>
      <button class="btn small" data-action="restore-task">Restore</button>
      <button class="btn small danger" data-action="delete-task">Delete</button></div>`)
    .join("");
  page.innerHTML = `<div class="page-head"><h1>Archived</h1></div><div class="page-body">
    ${rows ? `<div class="rows">${rows}</div>` : `<div class="empty"><div><h2>Nothing archived</h2><p>Archived work items leave the board and wait here, with their history.</p></div></div>`}</div>`;
}

function renderProjects(page) {
  const rows = S.allProjects
    .map((p, i) => `<div class="row" data-project-row="${e(p.id)}">${projectIcon(p)}
      <span class="grow">${e(p.name)} <span class="sub">${e(p.key)}${p.archived ? " · archived" : ""}</span></span>
      <button class="btn ghost icon small" data-action="project-up" title="Move up" ${i === 0 ? "disabled" : ""}>↑</button>
      <button class="btn ghost icon small" data-action="project-down" title="Move down" ${i === S.allProjects.length - 1 ? "disabled" : ""}>↓</button>
      ${p.archived ? `<button class="btn small" data-action="project-restore">Restore</button>` : `<button class="btn small" data-project="${e(p.id)}" data-goto="board">Open</button><button class="btn small" data-action="project-archive">Archive</button>`}
    </div>`)
    .join("");
  page.innerHTML = `<div class="page-head"><h1>Projects</h1><button class="btn primary small" data-action="new-project">${ICON.plus} New Project</button></div>
    <div class="page-body"><div class="rows">${rows || `<div class="row sub">No projects yet.</div>`}</div>
    <p style="color:var(--text-3);font-size:13px">Export, import, backups, and the agent setup are in <a href="#" data-goto-settings="data">Settings</a> (Ctrl+,).</p>
    </div>`;
}

const BACKUP_KIND = {
  daily: "Daily", manual: "Made by hand", before_import: "Before an import",
  before_restore: "Before a restore", before_upgrade: "Before an upgrade",
};

async function loadBackups() {
  const list = $("#backups");
  if (!list) return;
  const backups = await api("backups").catch(() => []);
  if (!$("#backups")) return;
  const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
  list.innerHTML = backups.length
    ? backups.map((b) => `<div class="row" data-backup="${e(b.name)}">${ICON.archive}
        <span class="grow">${e(shortDate(b.date))}${b.time ? `, ${e(b.time)}` : ""} <span class="sub">${e(BACKUP_KIND[b.kind] ?? b.kind)}</span></span>
        <span class="sub">${e(size(b.size))}</span>
        <button class="btn small" data-action="restore-backup">Restore…</button></div>`).join("")
    : `<div class="row sub">No backups yet. The first one is made when Laneboard starts.</div>`;
}

async function restoreBackup(name) {
  const backup = (await api("backups")).find((b) => b.name === name);
  if (!backup) return;
  const when = `${shortDate(backup.date)}${backup.time ? `, ${backup.time}` : ""}`;
  const sure = await confirmDialog(
    `Restore the backup from ${when}?`,
    "All projects and work items go back to how they were then. What you have now is backed up first, so this can be undone.",
    "Restore",
  );
  if (!sure) return;
  await flushPending();
  try {
    await api("restore_backup", { name });
    S.selectedId = null;
    toast(`Restored the backup from ${when}.`);
    await reload();
    openSettings("data");
  } catch {
    // shown as a toast
  }
}

// ---------------------------------------------------------------- Settings (Ctrl+,)

const SETTINGS_TABS = [
  ["general", "General"], ["appearance", "Appearance"], ["board", "Board and sidebar"],
  ["data", "Data and backups"], ["agents", "Agents"], ["about", "About"],
];

function settingRow(label, hint, control) {
  return `<div class="row"><div class="label">${e(label)}${hint ? `<span class="hint">${e(hint)}</span>` : ""}</div>${control}</div>`;
}
function prefToggle(key) {
  const value = key.startsWith("card.") ? P.card[key.slice(5)] : P[key];
  return `<input type="checkbox" class="toggle" data-pref="${key}"${value ? " checked" : ""}>`;
}
function prefSelect(key, options, kind = "text") {
  return `<select class="field" data-pref="${key}" data-kind="${kind}">${options
    .map(([value, label]) => `<option value="${e(String(value))}"${String(P[key]) === String(value) ? " selected" : ""}>${e(label)}</option>`)
    .join("")}</select>`;
}

function renderAppSettings(page) {
  const tab = S.settingsTab;
  const tabs = SETTINGS_TABS.map(([id, name]) => `<button class="${id === tab ? "on" : ""}" data-settings-tab="${id}">${name}</button>`).join("");
  let body = "";
  if (tab === "general") {
    body = `<div class="rows">
      ${settingRow("Open at start", "What Laneboard shows when it starts.", prefSelect("launch", [["last", "Where I left off"], ["overview", "Overview"], ["board", "Work items"]]))}
      ${settingRow("Add new work items", "In their lane, from the + buttons and Ctrl+N.", prefSelect("newAtTop", [[true, "At the top"], [false, "At the bottom"]], "bool"))}
      ${settingRow("Ask before deleting work items", "Archiving never asks: it can be undone.", prefToggle("confirmDeletes"))}
      ${settingRow("Check for updates", "Once a day at start, Laneboard asks GitHub for its latest version. Nothing else is sent.", `<input type="checkbox" class="toggle" data-setting="check_for_updates"${S.settings?.check_for_updates ?? true ? " checked" : ""}>`)}
    </div>`;
  } else if (tab === "appearance") {
    body = `<div class="rows">
      ${settingRow("Theme", "", prefSelect("theme", [["system", "Follow Windows"], ["light", "Light"], ["dark", "Dark"]]))}
      ${settingRow("Accent color", "Buttons, selection, and links.", prefSelect("accent", [["project", "Each project's color"], ...Object.keys(COLORS).map((c) => [c, c[0].toUpperCase() + c.slice(1)])]))}
      ${settingRow("Cards", "", prefSelect("density", [["comfortable", "Comfortable"], ["compact", "Compact"]]))}
      ${settingRow("Window material", S.info?.mica_supported ? "Behind the sidebar. Mica takes your desktop's colors and dims when the window isn't active; Mica Alt tints more strongly; Acrylic is see-through but can lag while moving or resizing the window." : "Needs Windows 11.", `<select class="field" data-setting="backdrop"${S.info?.mica_supported ? "" : " disabled"}>${[["mica", "Mica"], ["tabbed", "Mica Alt"], ["acrylic", "Acrylic"], ["none", "None"]].map(([value, name]) => `<option value="${value}"${(S.info?.mica_supported ? S.settings?.backdrop ?? "mica" : "none") === value ? " selected" : ""}>${name}</option>`).join("")}</select>`)}
    </div>
    <p style="color:var(--text-3);font-size:13px">Each project's own colors, gradient, and sidebar look are in its Project settings.</p>`;
  } else if (tab === "board") {
    body = `<div class="section-title">Board</div><div class="rows">
      ${settingRow("Show the Backlog as the first column", "", prefToggle("showBacklog"))}
      ${settingRow("Done lanes show", "Older finished items stay in your data and exports.", prefSelect("doneDays", [[0, "Everything"], [7, "The last 7 days"], [30, "The last 30 days"]], "number"))}
    </div>
    <div class="section-title">Show on cards</div><div class="rows">
      ${settingRow("Type and id", "", prefToggle("card.id"))}
      ${settingRow("Priority", "", prefToggle("card.priority"))}
      ${settingRow("Due date", "", prefToggle("card.due"))}
      ${settingRow("Module", "", prefToggle("card.module"))}
      ${settingRow("Labels", "", prefToggle("card.labels"))}
    </div>
    <div class="section-title">Sidebar</div><div class="rows">
      ${settingRow("Show pinned items", "", prefToggle("showPins"))}
      ${settingRow("Show modules and labels", "", prefToggle("showPlanning"))}
      ${settingRow("Width", "Drag the sidebar's edge to change it.", `<button class="btn small" data-action="reset-sidebar">Reset</button>`)}
    </div>`;
  } else if (tab === "data") {
    const automatic = S.settings?.automatic_backups ?? true;
    body = `<div class="rows">
      ${settingRow("Data file", S.info?.path ?? "", `<button class="btn small" data-action="copy-path">Copy path</button>`)}
      ${settingRow("Export and import", "JSON files, the same format as OpenBoard for Mac.", `<div style="display:flex;gap:8px"><button class="btn small" data-action="export-all">Export all…</button><button class="btn small" data-action="import">Import…</button></div>`)}
    </div>
    <div class="section-title">Backups</div><div class="rows">
      ${settingRow("Back up every day", "Before imports, restores, and upgrades Laneboard always backs up. Kept: the last week, then one a month for half a year.", `<input type="checkbox" class="toggle" data-setting="automatic_backups"${automatic ? " checked" : ""}>`)}
      ${settingRow("Backups", "", `<div style="display:flex;gap:8px"><button class="btn small" data-action="back-up-now">Back up now</button><button class="btn small" data-action="open-backups">Open folder</button></div>`)}
    </div>
    <div class="rows" id="backups" style="margin-top:10px"><div class="row sub">Loading…</div></div>`;
    setTimeout(loadBackups);
  } else if (tab === "agents") {
    const line = `claude mcp add laneboard -- "${S.info?.exe ?? "Laneboard.exe"}" mcp`;
    body = `<p style="color:var(--text-2)">Agents read and change your work items with Laneboard's command, or as an MCP server. Every change shows here within a second and is kept in the item's history; agents archive instead of deleting.</p>
    <div class="section-title">Claude Code</div>
    <div style="display:flex;gap:8px;align-items:flex-start">
      <code style="user-select:text;flex:1;display:block;padding:10px;background:var(--lane);border-radius:8px;font:12.5px var(--mono);white-space:pre-wrap;overflow-wrap:anywhere">${e(line)}</code>
      <button class="btn small" data-action="copy-mcp">Copy</button></div>
    <div class="section-title">Command</div>
    <div class="rows" id="terminal-command">${terminalRow()}</div>
    <p style="color:var(--text-2)">With arguments, <code>Laneboard.exe</code> is the <code>laneboard</code> command: <code>laneboard tasks WEB</code>, <code>laneboard help</code>.</p>`;
    setTimeout(loadTerminalCommand);
  } else {
    body = `<div class="rows">
      ${settingRow(`Laneboard ${S.info?.version ?? ""}`, "A small project manager for one person. Based on OpenBoard for Mac. MIT license.", `<div style="display:flex;gap:8px"><button class="btn small" data-action="check-updates">Check for updates</button><button class="btn small" data-action="open-releases">Release notes</button></div>`)}
    </div>`;
  }
  page.innerHTML = `<div class="page-head"><h1>Settings</h1><button class="btn ghost icon small" data-action="close-settings" title="Close (Esc)">${ICON.close}</button></div>
    <nav class="settings-tabs">${tabs}</nav>
    <div class="page-body"><div class="settings">${body}</div></div>`;
}

function terminalRow() {
  const t = S.terminal;
  const hint = !t
    ? "Checking…"
    : t.state === "moved"
      ? "Laneboard has moved since it was added. Turn this off and on, or click Update, to use the new folder."
      : `Adds ${t.folder} to your PATH (yours only, no admin rights). Terminals opened afterwards find it.`;
  const update = t?.state === "moved" ? `<button class="btn small" data-action="terminal-update">Update</button>` : "";
  return settingRow("Use laneboard in terminals", hint,
    `<div style="display:flex;gap:8px;align-items:center">${update}<input type="checkbox" class="toggle" data-terminal${t?.state === "on" ? " checked" : ""}${t ? "" : " disabled"}></div>`);
}

async function loadTerminalCommand() {
  try {
    S.terminal = await invoke("terminal_command");
  } catch (error) {
    S.terminal = null;
    return toast(String(error), true);
  }
  const node = $("#terminal-command");
  if (node) node.innerHTML = terminalRow();
}

async function setTerminalCommand(on) {
  try {
    S.terminal = await invoke("set_terminal_command", { on });
    toast(on ? "Open a new terminal and try: laneboard projects" : "Removed from your PATH.");
  } catch (error) {
    toast(String(error), true);
  }
  const node = $("#terminal-command");
  if (node) node.innerHTML = terminalRow();
}

// ---------------------------------------------------------------- updates (#6)

async function checkForUpdate(force) {
  let found;
  try {
    found = await invoke("check_for_update", { force });
  } catch (error) {
    if (force) toast(String(error), true);
    return;
  }
  if (found) showUpdate(found);
  else if (force) toast(`Laneboard ${S.info?.version ?? ""} is the latest version.`);
}

function showUpdate(update) {
  const node = $("#update");
  const action = update.can_install
    ? `<button class="btn primary small" data-update="install">Update and restart</button>`
    : `<button class="btn primary small" data-update="page">Download…</button>`;
  node.innerHTML = `<div class="update-head"><strong>Laneboard ${e(update.version)} is available</strong>
      <button class="btn ghost icon small" data-update="later" title="Later">${ICON.close}</button></div>
    <div class="update-notes md">${renderMarkdown(update.notes) || "<p>No release notes.</p>"}</div>
    ${update.can_install ? "" : `<p class="update-hint">Laneboard can't replace itself in this folder: download the new version and put it in place of this one.</p>`}
    <div class="update-actions"><button class="btn ghost small" data-update="skip">Skip this version</button>
      <span style="flex:1"></span><button class="btn small" data-update="later">Later</button>${action}</div>`;
  node.dataset.version = update.version;
  node.dataset.page = update.page;
  node.hidden = false;
}

async function updateAction(what, button) {
  const node = $("#update");
  if (what === "later") node.hidden = true;
  if (what === "skip") {
    node.hidden = true;
    await invoke("skip_update", { version: node.dataset.version }).catch((error) => toast(String(error), true));
  }
  if (what === "page") {
    await invoke("open_link", { url: node.dataset.page }).catch((error) => toast(String(error), true));
  }
  if (what === "install") {
    flushPending();
    button.disabled = true;
    button.textContent = "Downloading…";
    try {
      await invoke("install_update");
    } catch (error) {
      button.disabled = false;
      button.textContent = "Update and restart";
      toast(String(error), true);
    }
  }
}

// ---------------------------------------------------------------- emoji picker (#4)

const PICKER_COLUMNS = 9;
let picker = null; // { onPick, current, group, query, index, list }

function recentEmoji() {
  try {
    return JSON.parse(localStorage.getItem("recentEmoji") || "[]").filter((x) => typeof x === "string").slice(0, 18);
  } catch {
    return [];
  }
}

/** The emoji to show: what matches the search (every word must start a word of an emoji's names), or a group. */
function pickerList() {
  const words = picker.query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    const seen = new Set();
    return EMOJI.filter((item) => {
      const names = item.words.split(" ");
      const match = words.every((word) => names.some((name) => name.startsWith(word)));
      if (!match || seen.has(item.emoji)) return false;
      seen.add(item.emoji);
      return true;
    }).map((item) => [item.emoji, item.words]);
  }
  if (picker.group === "Recent") {
    return recentEmoji().map((emoji) => [emoji, EMOJI.find((item) => item.emoji === emoji)?.words ?? ""]);
  }
  return EMOJI.filter((item) => item.group === picker.group).map((item) => [item.emoji, item.words]);
}

function renderPicker() {
  const node = $("#emoji-picker");
  picker.list = pickerList();
  picker.index = Math.max(0, Math.min(picker.index, picker.list.length - 1));
  const groups = [["Recent", "🕘"], ...EMOJI_GROUPS.map((g) => [g.name, g.icon])];
  $(".emoji-tabs", node).innerHTML = groups
    .map(([name, icon]) => `<button type="button" class="${!picker.query && name === picker.group ? "on" : ""}" data-emoji-group="${e(name)}" title="${e(name)}">${icon}</button>`)
    .join("");
  const grid = $(".emoji-grid", node);
  grid.innerHTML = picker.list.length
    ? picker.list.map(([emoji, words], i) => `<button type="button" class="${i === picker.index ? "on" : ""}${emoji === picker.current ? " current" : ""}" data-emoji="${e(emoji)}" title="${e(words.split(" ").slice(0, 3).join(", "))}">${e(emoji)}</button>`).join("")
    : `<p class="emoji-empty">${picker.group === "Recent" && !picker.query ? "Emoji you pick show here." : "No emoji found."}</p>`;
  grid.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  const selected = picker.list[picker.index];
  $(".emoji-name", node).textContent = selected ? selected[1].split(" ").slice(0, 3).join(", ") : "";
}

/** Opens the picker under `anchor`; `onPick` gets the chosen emoji, or "" for "No icon". */
function openEmojiPicker(anchor, current, onPick) {
  const node = $("#emoji-picker");
  node.innerHTML = `<input class="field" data-emoji-search placeholder="Search emoji" autocomplete="off" spellcheck="false">
    <div class="emoji-tabs"></div><div class="emoji-grid"></div>
    <div class="emoji-foot"><span class="emoji-name"></span><button type="button" class="btn small" data-emoji-none>No icon</button></div>`;
  picker = { onPick, current: current ?? "", group: recentEmoji().length ? "Recent" : EMOJI_GROUPS[0].name, query: "", index: 0, list: [] };
  renderPicker();
  node.hidden = false;
  const rect = anchor.getBoundingClientRect();
  node.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - node.offsetWidth - 8))}px`;
  node.style.top = `${rect.bottom + node.offsetHeight + 8 > innerHeight ? Math.max(8, rect.top - node.offsetHeight - 4) : rect.bottom + 4}px`;
  const search = $("[data-emoji-search]", node);
  search.oninput = () => {
    picker.query = search.value;
    picker.index = 0;
    renderPicker();
  };
  search.onkeydown = (event) => {
    const moves = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: PICKER_COLUMNS, ArrowUp: -PICKER_COLUMNS };
    if (event.key in moves && picker.list.length) {
      event.preventDefault();
      picker.index = Math.max(0, Math.min(picker.list.length - 1, picker.index + moves[event.key]));
      renderPicker();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (picker.list[picker.index]) pickEmoji(picker.list[picker.index][0]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeEmojiPicker();
    }
  };
  node.onclick = (event) => {
    const emoji = event.target.closest("[data-emoji]");
    if (emoji) return pickEmoji(emoji.dataset.emoji);
    if (event.target.closest("[data-emoji-none]")) return pickEmoji("");
    const group = event.target.closest("[data-emoji-group]");
    if (group) {
      picker.group = group.dataset.emojiGroup;
      picker.query = search.value = "";
      picker.index = 0;
      renderPicker();
      search.focus();
    }
  };
  search.focus();
}

function pickEmoji(emoji) {
  const { onPick } = picker;
  if (emoji) localStorage.setItem("recentEmoji", JSON.stringify([emoji, ...recentEmoji().filter((x) => x !== emoji)].slice(0, 18)));
  closeEmojiPicker();
  onPick(emoji);
}

function closeEmojiPicker() {
  const node = $("#emoji-picker");
  if (node.hidden) return false;
  node.hidden = true;
  node.innerHTML = "";
  picker = null;
  return true;
}

function openSettings(tab) {
  if (S.view !== "app-settings") S.backFromSettings = S.view;
  if (tab) S.settingsTab = tab;
  localStorage.setItem("settingsTab", S.settingsTab);
  setView("app-settings");
}
function closeSettings() {
  setView(S.backFromSettings && S.backFromSettings !== "app-settings" ? S.backFromSettings : "board");
}

function renderSettings(page, p) {
  const theme = p.theme_colors ?? [];
  const lanes = S.lanes
    .map((lane, i) => `<div class="row" data-lane-row="${e(lane.id)}">${statusIcon(lane.status)}
      <input class="field grow" data-lane-name value="${e(lane.name)}" style="max-width:260px">
      ${lane.status === "backlog" ? `<span class="sub grow">Backlog</span>` : `<select class="field" data-lane-status style="width:150px">${STATUSES.filter(([s]) => s !== "backlog").map(([s, n]) => `<option value="${s}"${s === lane.status ? " selected" : ""}>${n}</option>`).join("")}</select><span class="grow"></span>`}
      <button class="btn ghost icon small" data-action="lane-up" ${i <= 1 || lane.status === "backlog" ? "disabled" : ""} title="Move left">↑</button>
      <button class="btn ghost icon small" data-action="lane-down" ${i === S.lanes.length - 1 || lane.status === "backlog" ? "disabled" : ""} title="Move right">↓</button>
      ${lane.status === "backlog" ? "" : `<button class="btn ghost icon small danger" data-action="lane-delete" title="Delete">${ICON.close}</button>`}</div>`)
    .join("");
  page.innerHTML = `<div class="page-head"><h1>Project settings</h1></div><div class="page-body" data-settings>
    <div style="max-width:620px">
    <label class="row"><span>Name</span><input class="field" data-project-field="name" value="${e(p.name)}"></label>
    <label class="row"><span>Key</span><input class="field" data-project-field="key" value="${e(p.key)}" style="max-width:120px;text-transform:uppercase"></label>
    <div class="row field-row"><span>Icon</span><button type="button" class="btn icon-pick" data-action="pick-project-icon" data-opens-picker title="Choose an emoji">${projectIcon(p, 22)}<span>Choose…</span></button></div>
    <label class="row"><span>Color</span><div class="swatches" data-project-color>${Object.keys(COLORS).filter((c) => c !== "gray").map((c) => `<span class="swatch${c === p.color ? " on" : ""}" data-color="${c}" style="background:${COLORS[c]}"></span>`).join("")}</div></label>
    <label class="row"><span>Theme</span><div style="display:flex;gap:6px;align-items:center" data-theme-colors>
      ${[0, 1, 2].map((i) => `<input type="color" data-theme-index="${i}" value="${e(theme[i] ?? colorOf(p.color))}" style="width:36px;height:28px;border:0;background:none;${i >= Math.max(theme.length, 1) + 1 ? "opacity:.35" : ""}" title="${i < theme.length ? "Theme color" : "Add a color"}">`).join("")}
      <button class="btn small" data-action="theme-clear">Use project color</button></div></label>
    <label class="row"><span>Sidebar</span><select class="field" data-project-field="theme_mode" style="max-width:160px">${["auto", "light", "dark"].map((m) => `<option value="${m}"${p.theme_mode === m ? " selected" : ""}>${m === "auto" ? "Follow Windows" : m[0].toUpperCase() + m.slice(1)}</option>`).join("")}</select></label>
    <label class="row"><span>Intensity</span><input type="range" min="0" max="100" data-project-field="theme_intensity" value="${p.theme_intensity}"></label>
    <label class="row"><span>Notes</span><textarea class="field" data-project-field="notes" rows="3">${e(p.notes)}</textarea></label>
    </div>
    <div class="section-title">Lanes</div>
    <div class="rows">${lanes}</div>
    <div style="margin-top:8px"><button class="btn small" data-action="new-lane">${ICON.plus} Add lane</button></div>
    <div class="section-title">Data</div>
    <button class="btn" data-action="export-project">Export ${e(p.name)}…</button>
    <div class="section-title">Danger zone</div>
    <div style="display:flex;gap:8px"><button class="btn" data-action="archive-project">Archive project</button>
    <button class="btn danger" data-action="delete-project">Delete project…</button></div>
    </div>`;
}

// ---------------------------------------------------------------- task panel

function renderPanel() {
  const panel = $("#panel");
  const task = S.selectedId && taskById(S.selectedId);
  if (!task) {
    panel.hidden = true;
    panel.dataset.task = "";
    return;
  }
  // Don't redraw under the user's fingers: a reload while typing keeps the fields as they are.
  if (panel.dataset.task === task.id && panel.contains(document.activeElement) && isTyping()) return;
  panel.hidden = false;
  panel.dataset.task = task.id;
  const pinned = S.pins.some((pin) => pin.kind === "task" && pin.item_id === task.id);
  const pending = S.pending?.id === task.id ? S.pending : {};
  const title = pending.title ?? task.title;
  const notes = pending.notes ?? task.notes;
  const archived = !!task.archived_at;
  const options = (pairs, value) => pairs.map(([v, n]) => `<option value="${v}"${v === value ? " selected" : ""}>${e(n)}</option>`).join("");
  const details = `
    <div class="props">
      <span>Status</span><select class="field" data-prop="lane" ${archived ? "disabled" : ""}>${options(S.lanes.map((l) => [l.id, l.name]), task.lane_id)}</select>
      <span>Priority</span><select class="field" data-prop="priority">${options(PRIORITIES, task.priority)}</select>
      <span>Type</span><select class="field" data-prop="kind">${options(KINDS, task.kind)}</select>
      <span>Due date</span><div style="display:flex;gap:4px"><input type="date" class="field" data-prop="due_date" value="${e(task.due_date ?? "")}">${task.due_date ? `<button class="btn ghost icon" data-action="clear-due" title="No due date">${ICON.close}</button>` : ""}</div>
      <span>Module</span><select class="field" data-prop="module">${options([["", "No module"], ...S.modules.map((m) => [m.id, m.name])], task.module_id ?? "")}</select>
      <span>Labels</span><div class="label-picks">${S.labels.map((l) => `<span class="chip label-pick${task.label_ids.includes(l.id) ? " on" : ""}" data-toggle-label="${e(l.id)}"><span class="dot" style="background:${colorOf(l.color)}"></span>${e(l.name)}</span>`).join("") || `<span style="color:var(--text-3);font-size:13px">No labels in this project</span>`}</div>
      <span>Created</span><span style="color:var(--text-2)">${e(dateTime(task.created_at))}</span>
    </div>
    <div class="notes-head">Notes<span class="spacer"></span>${S.pending?.id === task.id && S.pending.notes !== undefined ? `<span class="unsaved">Unsaved</span>` : ""}
      <div class="format-bar" role="toolbar" aria-label="Format notes">${FORMAT_BUTTONS.map(([name, title, label]) => `<button class="btn ghost icon small" data-format="${name}" title="${title}" tabindex="-1">${label}</button>`).join("")}</div></div>
    <div class="notes-editor" data-notes></div>`;
  panel.innerHTML = `
    <div class="panel-head">${kindIcon(task.kind, 13)}<span>${e(taskKey(task))}</span>${archived ? `<span class="chip">Archived</span>` : ""}<span class="spacer"></span>
      <button class="btn ghost icon small" data-action="pin-task" title="${pinned ? "Unpin" : "Pin to sidebar"}" style="${pinned ? "color:var(--accent)" : ""}">${ICON.pin}</button>
      <button class="btn ghost icon small" data-action="task-menu" title="More">${ICON.more}</button>
      <button class="btn ghost icon small" data-action="close-panel" title="Close (Esc)">${ICON.close}</button></div>
    <textarea class="panel-title" data-title rows="1" spellcheck="true">${e(title)}</textarea>
    <div class="tabs"><button class="${S.panelTab === "details" ? "on" : ""}" data-tab="details">Details</button><button class="${S.panelTab === "history" ? "on" : ""}" data-tab="history">History</button></div>
    <div class="panel-body">${S.panelTab === "details" ? details : `<ul class="history"><li style="color:var(--text-3)">Loading…</li></ul>`}</div>`;
  S.notesView?.destroy();
  S.notesView = null;
  const notesBox = $("#panel [data-notes]");
  if (notesBox) {
    S.notesView = notesEditor(notesBox, notes, {
      onChange: (text) => editText("notes", text),
      onBlur: () => flushPending(),
      openLink: (url) => invoke("open_link", { url }).catch((error) => toast(String(error), true)),
      copy: (text) => navigator.clipboard.writeText(text).then(() => toast("Copied.")),
    });
  }
  growTitle();
  if (S.panelTab === "history") loadHistory(task.id);
}

// The bar above the notes: [command in notes-editor.js, tooltip, label].
const FORMAT_BUTTONS = [
  ["heading", "Heading", "<b>H</b>"],
  ["bold", "Bold (Ctrl+B)", "<b>B</b>"],
  ["italic", "Italic (Ctrl+I)", "<i style=\"font-family:Georgia,serif\">I</i>"],
  ["list", "List (Ctrl+Shift+8)", svg('<path d="M6 4h8M6 8h8M6 12h8"/><circle cx="2.8" cy="4" r=".7" fill="currentColor"/><circle cx="2.8" cy="8" r=".7" fill="currentColor"/><circle cx="2.8" cy="12" r=".7" fill="currentColor"/>')],
  ["checklist", "Checklist (Ctrl+Shift+9)", svg('<rect x="1.8" y="2.3" width="4" height="4" rx="1"/><path d="m2.6 11.2 1 1 1.8-2.2"/><rect x="1.8" y="9.3" width="4" height="4" rx="1"/><path d="M8 4.3h6M8 11.3h6"/>')],
  ["code", "Code", svg('<path d="m5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5l3.5 3.5-3.5 3.5"/>')],
  ["link", "Link", svg('<path d="M6.8 9.2a2.8 2.8 0 0 0 4 0l2-2a2.8 2.8 0 0 0-4-4l-.8.8"/><path d="M9.2 6.8a2.8 2.8 0 0 0-4 0l-2 2a2.8 2.8 0 0 0 4 4l.8-.8"/>')],
];

function growTitle() {
  const field = $("#panel [data-title]");
  if (!field) return;
  field.style.height = "auto";
  field.style.height = `${field.scrollHeight + 2}px`;
}

async function loadHistory(taskId) {
  const changes = await api("task_history", { task_id: taskId });
  if (S.selectedId !== taskId || S.panelTab !== "history") return;
  const list = $("#panel .history");
  if (!list) return;
  const describe = (c) => {
    if (c.field === "created") return `<span class="what">Created in</span> ${e(c.new_value)}`;
    if (c.field === "notes") return `<span class="what">Edited notes</span>${c.new_value ? `<div class="notes-change">${e(c.new_value)}</div>` : ""}`;
    if (c.field === "archived") return `<span class="what">Archived</span>`;
    if (c.field === "restored") return `<span class="what">Restored</span>`;
    const name = c.field.charAt(0).toUpperCase() + c.field.slice(1);
    const from = c.old_value ? `<span class="from">${e(c.old_value)}</span> → ` : "";
    return `<span class="what">${e(name)}:</span> ${from}${e(c.new_value || "none")}`;
  };
  list.innerHTML = changes.length
    ? [...changes].sort((a, b) => b.at - a.at).map((c) => `<li><div class="when">${e(dateTime(c.at))}</div>${describe(c)}</li>`).join("")
    : `<li style="color:var(--text-3)">No changes yet.</li>`;
}

async function selectTask(id, { focusTitle = false } = {}) {
  if (S.selectedId !== id) {
    await flushPending();
    S.selectedId = id;
  }
  renderSidebar();
  markSelection();
  renderPanel();
  if (focusTitle) {
    const field = $("#panel [data-title]");
    field?.focus();
    field?.select();
  }
}

function markSelection() {
  document.querySelectorAll("#page [data-task]").forEach((node) => node.classList.toggle("selected", node.dataset.task === S.selectedId));
}

function replaceTask(task) {
  const list = task.archived_at ? S.archived : S.tasks;
  const index = list.findIndex((t) => t.id === task.id);
  if (index >= 0) list[index] = task;
}

// Title and notes save after a 2 s pause, on Return (title), and on leaving the field.
let pendingTimer = null;
function editText(field, value) {
  const id = S.selectedId;
  if (!id) return;
  if (S.pending && S.pending.id !== id) flushPending();
  S.pending = { ...(S.pending ?? { id }), id, [field]: value };
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(flushPending, 2000);
  const head = $("#panel .notes-head");
  if (field === "notes" && head && !$(".unsaved", head)) {
    head.querySelector(".spacer").insertAdjacentHTML("afterend", `<span class="unsaved">Unsaved</span>`);
  }
}

async function flushPending() {
  clearTimeout(pendingTimer);
  const pending = S.pending;
  if (!pending) return;
  S.pending = null;
  const task = taskById(pending.id);
  if (!task) return;
  const changes = {};
  if (pending.title !== undefined && pending.title.trim() && pending.title !== task.title) changes.title = pending.title.trim();
  if (pending.notes !== undefined && pending.notes !== task.notes) changes.notes = pending.notes;
  $("#panel .unsaved")?.remove();
  if (!Object.keys(changes).length) return;
  try {
    const saved = await api("update_task", { task: { ...task, ...changes } });
    replaceTask(saved);
    const card = document.querySelector(`#page [data-task="${saved.id}"] .title`);
    if (card) card.textContent = saved.title;
  } catch {
    // The error shows as a toast; the field keeps what was typed.
  }
}

async function updateTask(id, changes) {
  const task = taskById(id);
  if (!task) return;
  await flushPending();
  const saved = await api("update_task", { task: { ...taskById(id), ...changes } });
  replaceTask(saved);
  render();
}

async function moveTask(id, laneId, index) {
  await flushPending();
  await api("move_task", { id, lane_id: laneId, index });
  S.tasks = await api("tasks", { project_id: S.projectId });
  render();
}

async function moveTaskBy(id, step) {
  const task = taskById(id);
  if (!task || task.archived_at) return;
  const index = S.lanes.findIndex((l) => l.id === task.lane_id);
  const lane = S.lanes[index + step];
  if (lane) await moveTask(id, lane.id, 0);
}

async function markDone(id) {
  const task = taskById(id);
  if (!task || task.archived_at) return;
  await flushPending();
  await api("set_task_status", { id, status: task.status === "done" ? "todo" : "done" });
  S.tasks = await api("tasks", { project_id: S.projectId });
  render();
}

async function archiveTask(id) {
  await flushPending();
  await api("archive_task", { id });
  if (S.selectedId === id) S.selectedId = null;
  toast("Archived. Restore it from Archived in the sidebar.");
  await loadProject();
}

async function deleteTask(id) {
  const task = taskById(id);
  if (!task) return;
  if (P.confirmDeletes) {
    const sure = await confirmDialog(`Delete ${taskKey(task)} for good?`, "It can't be restored, and its history goes too. Archive keeps it instead.", "Delete");
    if (!sure) return;
  }
  S.pending = null;
  await api("delete_task", { id });
  if (S.selectedId === id) S.selectedId = null;
  await loadProject();
}

async function togglePin(kind, itemId) {
  const pinned = S.pins.some((pin) => pin.kind === kind && pin.item_id === itemId);
  await api(pinned ? "unpin_item" : "pin_item", { kind, item_id: itemId });
  S.pins = await api("pins", { project_id: S.projectId });
  render();
}

// ---------------------------------------------------------------- dialogs

function openOverlay(html, onClose) {
  const overlay = $("#overlay");
  closeMenu();
  overlay.innerHTML = html;
  overlay.hidden = false;
  overlay.onclose = onClose;
  return overlay.firstElementChild;
}
function closeOverlay() {
  const overlay = $("#overlay");
  if (overlay.hidden) return false;
  overlay.hidden = true;
  overlay.innerHTML = "";
  const done = overlay.onclose;
  overlay.onclose = null;
  done?.();
  return true;
}

function confirmDialog(title, message, action = "OK") {
  return new Promise((resolve) => {
    let answer = false;
    const box = openOverlay(
      `<div class="dialog" role="dialog"><h2>${e(title)}</h2><p style="color:var(--text-2);margin:0">${e(message)}</p>
        <div class="actions"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-ok>${e(action)}</button></div></div>`,
      () => resolve(answer),
    );
    $("[data-ok]", box).onclick = () => { answer = true; closeOverlay(); };
    $("[data-cancel]", box).onclick = () => closeOverlay();
    $("[data-ok]", box).focus();
  });
}

function promptDialog(title, fields, action = "Save") {
  return new Promise((resolve) => {
    let answer = null;
    const inputs = fields
      .map((f) => f.options
        ? `<label class="row"><span>${e(f.label)}</span><select class="field" name="${f.name}">${f.options.map(([v, n]) => `<option value="${e(v)}"${v === f.value ? " selected" : ""}>${e(n)}</option>`).join("")}</select></label>`
        : `<label class="row"><span>${e(f.label)}</span><input class="field" name="${f.name}" value="${e(f.value ?? "")}" placeholder="${e(f.placeholder ?? "")}"></label>`)
      .join("");
    const box = openOverlay(
      `<form class="dialog"><h2>${e(title)}</h2>${inputs}<div class="actions"><button type="button" class="btn" data-cancel>Cancel</button><button class="btn primary">${e(action)}</button></div></form>`,
      () => resolve(answer),
    );
    box.onsubmit = (event) => {
      event.preventDefault();
      answer = Object.fromEntries(new FormData(box));
      closeOverlay();
    };
    $("[data-cancel]", box).onclick = () => closeOverlay();
    box.querySelector("input, select")?.focus();
  });
}

async function newTaskDialog(laneId) {
  const p = project();
  if (!p) return newProjectDialog();
  const defaultLane = laneId ?? S.lanes.find((l) => l.status === "todo")?.id ?? S.lanes[0]?.id;
  const options = (pairs, value) => pairs.map(([v, n]) => `<option value="${e(v)}"${v === value ? " selected" : ""}>${e(n)}</option>`).join("");
  const box = openOverlay(`<form class="dialog" style="width:min(720px,calc(100vw - 40px))">
    <div style="color:var(--text-3);font-size:12px;margin-bottom:6px">${projectIcon(p, 16)} ${e(p.name)} · New work item</div>
    <input class="field title-input" name="title" placeholder="Title" autocomplete="off">
    <textarea class="field" name="notes" rows="5" placeholder="Notes (Markdown)" style="margin-top:8px;font:13px/1.5 var(--mono)"></textarea>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px">
      <select class="field" name="lane">${options(S.lanes.map((l) => [l.id, l.name]), defaultLane)}</select>
      <select class="field" name="priority">${options(PRIORITIES, "none")}</select>
      <select class="field" name="kind">${options(KINDS, "task")}</select>
      <input type="date" class="field" name="due">
      <select class="field" name="module">${options([["", "No module"], ...S.modules.map((m) => [m.id, m.name])], S.filter.module ?? "")}</select>
    </div>
    ${S.labels.length ? `<div class="label-picks" style="margin-top:10px">${S.labels.map((l) => `<span class="chip label-pick${S.filter.label === l.id ? " on" : ""}" data-toggle-label="${e(l.id)}"><span class="dot" style="background:${colorOf(l.color)}"></span>${e(l.name)}</span>`).join("")}</div>` : ""}
    <div class="actions"><label style="margin-right:auto;display:flex;gap:6px;align-items:center;color:var(--text-2)"><input type="checkbox" name="more"> Create more</label>
      <button type="button" class="btn" data-cancel>Cancel</button><button class="btn primary">Create</button></div></form>`);
  box.addEventListener("click", (event) => {
    const pick = event.target.closest("[data-toggle-label]");
    if (pick) pick.classList.toggle("on");
  });
  $("[data-cancel]", box).onclick = () => closeOverlay();
  $("[name=title]", box).focus();
  box.onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(box));
    if (!data.title.trim()) return $("[name=title]", box).focus();
    const labelIds = [...box.querySelectorAll(".label-pick.on")].map((n) => n.dataset.toggleLabel);
    try {
      let task = await api("create_task", { lane_id: data.lane, title: data.title, at_top: P.newAtTop });
      const extra = {
        notes: data.notes ?? "",
        priority: data.priority,
        kind: data.kind,
        due_date: data.due || null,
        module_id: data.module || null,
      };
      if (extra.notes || extra.priority !== "none" || extra.kind !== "task" || extra.due_date || extra.module_id) {
        task = await api("update_task", { task: { ...task, ...extra } });
      }
      if (labelIds.length) task = await api("set_task_labels", { task_id: task.id, label_ids: labelIds });
      S.tasks = await api("tasks", { project_id: S.projectId });
      if (data.more) {
        $("[name=title]", box).value = "";
        $("[name=notes]", box).value = "";
        $("[name=title]", box).focus();
        toast(`Created ${taskKey(task)}`);
        render();
      } else {
        closeOverlay();
        if (!["board"].includes(S.view)) setView("board", false);
        S.selectedId = task.id;
        render();
      }
    } catch {
      // shown as a toast
    }
  };
}

async function newProjectDialog() {
  const box = openOverlay(`<form class="dialog"><h2>New Project</h2>
    <label class="row"><span>Name</span><input class="field" name="name" placeholder="Website" autocomplete="off"></label>
    <label class="row"><span>Key</span><input class="field" name="key" placeholder="WEB" style="max-width:120px;text-transform:uppercase" autocomplete="off"></label>
    <div class="row field-row"><span>Icon</span><button type="button" class="btn icon-pick" data-new-icon data-opens-picker title="Choose an emoji"><span class="project-icon" style="width:22px;height:22px">📁</span><span>Choose…</span></button><input type="hidden" name="icon"></div>
    <label class="row"><span>Color</span><div class="swatches">${Object.keys(COLORS).filter((c) => c !== "gray").map((c, i) => `<span class="swatch${i === S.projects.length % 8 ? " on" : ""}" data-color="${c}" style="background:${COLORS[c]}"></span>`).join("")}</div></label>
    <div class="actions"><button type="button" class="btn" data-cancel>Cancel</button><button class="btn primary">Create</button></div></form>`);
  const name = $("[name=name]", box);
  const key = $("[name=key]", box);
  let keyEdited = false;
  key.oninput = () => (keyEdited = true);
  name.oninput = async () => {
    if (keyEdited) return;
    key.value = name.value.trim() ? await api("suggest_project_key", { name: name.value }).catch(() => "") : "";
  };
  box.addEventListener("click", (event) => {
    const iconButton = event.target.closest("[data-new-icon]");
    if (iconButton) {
      return openEmojiPicker(iconButton, $("[name=icon]", box).value, (icon) => {
        $("[name=icon]", box).value = icon;
        $(".project-icon", iconButton).textContent = icon || "📁";
      });
    }
    const swatch = event.target.closest("[data-color]");
    if (!swatch) return;
    box.querySelectorAll(".swatch").forEach((s) => s.classList.toggle("on", s === swatch));
  });
  $("[data-cancel]", box).onclick = () => closeOverlay();
  name.focus();
  box.onsubmit = async (event) => {
    event.preventDefault();
    if (!name.value.trim()) return name.focus();
    const draft = {
      name: name.value,
      key: key.value.trim().toUpperCase(),
      icon: $("[name=icon]", box).value.trim(),
      color: box.querySelector(".swatch.on")?.dataset.color ?? "",
      theme_colors: [],
      theme_mode: "auto",
      theme_intensity: 50,
      theme_grain: 0,
    };
    try {
      const created = await api("create_project_from", { draft });
      closeOverlay();
      await reload();
      await openProject(created.id, "board");
    } catch {
      // shown as a toast
    }
  };
}

// ---------------------------------------------------------------- search palette (Ctrl+K)

const COMMANDS = [
  ["New work item", "Ctrl+N", () => newTaskDialog()],
  ["New project", "Ctrl+Shift+N", () => newProjectDialog()],
  ["Overview", "", () => setView("overview")],
  ["Work items", "", () => setView("board")],
  ["Modules", "", () => setView("modules")],
  ["Labels", "", () => setView("labels")],
  ["Archived work items", "", () => setView("archived")],
  ["Project settings", "", () => setView("settings")],
  ["All projects", "Ctrl+P", () => setView("projects")],
  ["Settings", "Ctrl+,", () => openSettings()],
  ["Check for updates", "", () => checkForUpdate(true)],
  ["Back up now", "", () => api("back_up_now").then(() => toast("Backed up."))],
  ["Show Kanban", "", () => setLayout("kanban")],
  ["Show List", "", () => setLayout("list")],
  ["Hide or show the sidebar", "Ctrl+\\", () => toggleSidebar()],
  ["Next project", "Ctrl+Alt+→", () => stepProject(1)],
  ["Previous project", "Ctrl+Alt+←", () => stepProject(-1)],
  ["Export all projects…", "", () => exportData()],
  ["Import…", "", () => importData()],
];

function openPalette() {
  const box = openOverlay(`<div class="palette"><input placeholder="Search work items, projects, modules, or type a command" autocomplete="off" spellcheck="false"><div class="results"></div></div>`);
  const input = $("input", box);
  const results = $(".results", box);
  let hits = [];
  let current = 0;
  let generation = 0;

  const draw = () => {
    let group = "";
    results.innerHTML = hits
      .map((hit, i) => {
        const head = hit.group !== group ? `<div class="group">${(group = hit.group)}</div>` : "";
        return `${head}<div class="hit${i === current ? " on" : ""}" data-hit="${i}">${hit.icon ?? ""}<span>${e(hit.title)}</span>${hit.sub ? `<span class="sub">${e(hit.sub)}</span>` : ""}</div>`;
      })
      .join("") || `<div class="group" style="text-transform:none">Nothing found</div>`;
    results.querySelector(".hit.on")?.scrollIntoView({ block: "nearest" });
  };
  const search = async () => {
    const query = input.value.trim();
    const mine = ++generation;
    const commands = COMMANDS.filter(([name]) => !query || name.toLowerCase().includes(query.toLowerCase())).map(([title, key, run]) => ({ group: "Commands", title, sub: key, run }));
    let found = { projects: [], tasks: [], modules: [] };
    if (query) found = await api("search", { query, limit: 30 }).catch(() => found);
    if (mine !== generation) return;
    hits = [
      ...found.tasks.map((t) => ({ group: "Work items", icon: statusIcon(t.status), title: t.title, sub: `${projectById(t.project_id)?.key ?? ""}-${t.number}`, run: async () => { await openProject(t.project_id, "board"); await selectTask(t.id); } })),
      ...found.projects.map((p) => ({ group: "Projects", icon: projectIcon(p, 16), title: p.name, sub: p.key, run: () => openProject(p.id, "board") })),
      ...found.modules.map((m) => ({ group: "Modules", icon: ICON.module, title: m.name, sub: projectById(m.project_id)?.name ?? "", run: async () => { await openProject(m.project_id, "board"); S.filter.module = m.id; render(); } })),
      ...commands,
    ];
    current = 0;
    draw();
  };
  const run = (hit) => {
    if (!hit) return;
    closeOverlay();
    hit.run();
  };
  input.oninput = search;
  input.onkeydown = (event) => {
    if (event.key === "ArrowDown") { current = Math.min(current + 1, hits.length - 1); draw(); event.preventDefault(); }
    if (event.key === "ArrowUp") { current = Math.max(current - 1, 0); draw(); event.preventDefault(); }
    if (event.key === "Enter") { run(hits[current]); event.preventDefault(); }
  };
  results.onclick = (event) => {
    const hit = event.target.closest("[data-hit]");
    if (hit) run(hits[Number(hit.dataset.hit)]);
  };
  input.focus();
  search();
}

// ---------------------------------------------------------------- menus

function openMenu(anchor, items) {
  const menu = $("#menu");
  menu.innerHTML = items
    .map((item, i) => {
      if (item === "-") return `<div class="sep"></div>`;
      if (item.heading) return `<div class="heading">${e(item.heading)}</div>`;
      return `<div class="item${item.danger ? " danger" : ""}" data-item="${i}">${item.icon ?? ""}<span>${e(item.label)}</span>${item.key ? `<span class="key">${e(item.key)}</span>` : ""}</div>`;
    })
    .join("");
  menu.hidden = false;
  const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, bottom: anchor.y, top: anchor.y };
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  menu.style.left = `${Math.max(4, Math.min(rect.left, innerWidth - width - 8))}px`;
  menu.style.top = `${rect.bottom + height + 8 > innerHeight ? Math.max(4, rect.top - height - 4) : rect.bottom + 4}px`;
  menu.onclick = (event) => {
    const item = items[Number(event.target.closest("[data-item]")?.dataset.item)];
    if (!item) return;
    closeMenu();
    item.run();
  };
}
function closeMenu() {
  const menu = $("#menu");
  if (menu.hidden) return false;
  menu.hidden = true;
  return true;
}

function taskMenu(anchor, id) {
  const task = taskById(id);
  if (!task) return;
  const pinned = S.pins.some((pin) => pin.kind === "task" && pin.item_id === id);
  const items = [];
  if (task.archived_at) {
    items.push({ label: "Restore", run: () => restoreTask(id) });
  } else {
    items.push({ label: "Open", run: () => selectTask(id) });
    items.push({ label: "Rename", key: "F2", run: () => selectTask(id, { focusTitle: true }) });
    items.push({ label: task.status === "done" ? "Reopen" : "Mark done", key: "Ctrl+Enter", run: () => markDone(id) });
    items.push("-", { heading: "Move to" });
    for (const lane of S.lanes) if (lane.id !== task.lane_id) items.push({ label: lane.name, icon: statusIcon(lane.status), run: () => moveTask(id, lane.id, 0) });
    items.push("-", { heading: "Priority" });
    for (const [value, label] of PRIORITIES) if (value !== task.priority) items.push({ label, icon: priorityIcon(value), run: () => updateTask(id, { priority: value }) });
    items.push("-");
    items.push({ label: pinned ? "Unpin" : "Pin to sidebar", run: () => togglePin("task", id) });
    items.push({ label: "Copy id", run: () => navigator.clipboard.writeText(taskKey(task)) });
    items.push({ label: "Archive", key: "Ctrl+Shift+A", run: () => archiveTask(id) });
  }
  items.push({ label: "Delete…", danger: true, run: () => deleteTask(id) });
  openMenu(anchor, items);
}

async function restoreTask(id) {
  await api("restore_task", { id });
  await loadProject();
}

function laneMenu(anchor, laneId) {
  const lane = laneById(laneId);
  const index = S.lanes.indexOf(lane);
  const items = [{ label: "Rename…", run: async () => {
    const answer = await promptDialog("Rename lane", [{ name: "name", label: "Name", value: lane.name }]);
    if (answer) { await api("rename_lane", { id: lane.id, name: answer.name }); await loadProject(); }
  } }];
  if (lane.status !== "backlog") {
    items.push("-", { heading: "Lane type" });
    for (const [status, name] of STATUSES) if (status !== "backlog" && status !== lane.status) items.push({ label: name, icon: statusIcon(status), run: async () => { await api("set_lane_status", { id: lane.id, status }); await loadProject(); } });
    items.push("-");
    if (index > 1) items.push({ label: "Move left", run: () => moveLane(lane.id, index - 1) });
    if (index < S.lanes.length - 1) items.push({ label: "Move right", run: () => moveLane(lane.id, index + 1) });
    items.push({ label: "Delete…", danger: true, run: () => deleteLane(lane.id) });
  }
  openMenu(anchor, items);
}

async function moveLane(id, index) {
  await api("move_lane", { id, index });
  await loadProject();
}

async function deleteLane(id) {
  const lane = laneById(id);
  const others = S.lanes.filter((l) => l.id !== id);
  const count = S.tasks.filter((t) => t.lane_id === id).length;
  const answer = await promptDialog(`Delete “${lane.name}”?`, count ? [{ name: "target", label: `Move its ${count} items to`, options: others.map((l) => [l.id, l.name]), value: others[0]?.id }] : [], "Delete");
  if (!answer) return;
  await api("delete_lane", { id, move_tasks_to: answer.target ?? others[0]?.id ?? "" });
  await loadProject();
}

async function newLane() {
  const answer = await promptDialog("New lane", [
    { name: "name", label: "Name", placeholder: "Review" },
    { name: "status", label: "Type", options: [["todo", "To Do"], ["doing", "In Progress"], ["done", "Done"]], value: "doing" },
  ], "Add");
  if (!answer?.name?.trim()) return;
  await api("create_lane", { project_id: S.projectId, name: answer.name, status: answer.status });
  await loadProject();
}

function filterMenu(anchor) {
  const items = [{ heading: "Module" }];
  items.push({ label: "Any module", run: () => { S.filter.module = null; render(); } });
  for (const m of S.modules) items.push({ label: m.name, icon: S.filter.module === m.id ? ICON.check : ICON.module, run: () => { S.filter.module = m.id; render(); } });
  items.push("-", { heading: "Label" });
  items.push({ label: "Any label", run: () => { S.filter.label = null; render(); } });
  for (const l of S.labels) items.push({ label: l.name, icon: `<span class="dot" style="background:${colorOf(l.color)}"></span>`, run: () => { S.filter.label = l.id; render(); } });
  openMenu(anchor, items);
}

function projectMenu(anchor, id) {
  const p = projectById(id);
  if (!p) return;
  openMenu(anchor, [
    { label: "Open", run: () => openProject(id, "board") },
    { label: "Settings", run: () => openProject(id, "settings") },
    { label: "New work item", key: "Ctrl+N", run: async () => { await openProject(id); newTaskDialog(); } },
    "-",
    { label: "Export…", run: () => exportData(id) },
    { label: "Archive project", run: () => archiveProject(id) },
  ]);
}

async function archiveProject(id) {
  const p = projectById(id);
  const sure = await confirmDialog(`Archive ${p.name}?`, "It leaves the sidebar with everything in it. Restore it from All projects.", "Archive");
  if (!sure) return;
  await api("set_project_archived", { id, archived: true });
  await reload();
}

// ---------------------------------------------------------------- export and import

// The file dialogs are Rust's: the window never names a file itself.
async function exportData(projectId) {
  const p = projectId && projectById(projectId);
  const stamp = new Date().toISOString().slice(0, 10);
  try {
    const saved = await invoke("export_file", { projectId: projectId ?? null, suggestedName: `${p ? p.name : "Laneboard"} ${stamp}.json` });
    if (saved) toast("Exported.");
  } catch (error) {
    toast(String(error), true);
  }
}

async function importData() {
  let file;
  try {
    file = await invoke("choose_import_file");
  } catch (error) {
    return toast(String(error), true);
  }
  if (!file) return;
  const answer = await promptDialog("Import", [
    { name: "mode", label: "How", options: [["merge", "Add to my projects (same items are updated)"], ["replace", "Replace everything"]], value: "merge" },
  ], "Import");
  if (!answer) return;
  if (answer.mode === "replace" && !(await confirmDialog("Replace all data?", "Every project now in Laneboard is deleted first. Export a copy before, if unsure.", "Replace"))) return;
  try {
    const summary = await invoke("import_chosen_file", { mode: answer.mode });
    toast(`Imported ${summary.projects} projects and ${summary.tasks} work items.`);
    await reload();
  } catch (error) {
    toast(String(error), true);
  }
}

// ---------------------------------------------------------------- small helpers

function setLayout(layout) {
  S.layout = layout;
  localStorage.setItem("layout", layout);
  setView("board");
}

function toggleSidebar() {
  const hidden = localStorage.getItem("sidebar") === "hidden";
  localStorage.setItem("sidebar", hidden ? "shown" : "hidden");
  applyTheme();
}

function stepProject(step) {
  const index = S.projects.findIndex((p) => p.id === S.projectId);
  const next = S.projects[(index + step + S.projects.length) % S.projects.length];
  if (next) openProject(next.id);
}

let toastTimer = null;
function toast(message, error = false) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.toggle("error", error);
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (node.hidden = true), error ? 6000 : 2600);
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function shortDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const sameYear = y === new Date().getFullYear();
  return date.toLocaleDateString(undefined, sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
}
function dateTime(millis) {
  return new Date(millis).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

// ---------------------------------------------------------------- events

document.addEventListener("click", async (event) => {
  const target = event.target;
  if (!target.closest("#menu")) closeMenu();
  // By the event's path: the picker redraws what was clicked, which leaves the page.
  const path = event.composedPath();
  const inPicker = path.some((node) => node.id === "emoji-picker");
  if (!inPicker && !path.some((node) => node.dataset?.opensPicker !== undefined)) closeEmojiPicker();
  if (inPicker) return;
  if (target.id === "overlay") return closeOverlay();

  const link = target.closest("a[data-link]");
  if (link) {
    event.preventDefault();
    return invoke("open_link", { url: link.getAttribute("href") }).catch((error) => toast(String(error), true));
  }
  const copy = target.closest("[data-copy]");
  if (copy) {
    navigator.clipboard.writeText(copy.parentElement.querySelector("code").textContent);
    return toast("Copied.");
  }
  if (target.closest("#overlay")) return;

  const action = target.closest("[data-action]")?.dataset.action;
  const taskNode = target.closest("[data-task]");
  const inPanel = target.closest("#panel");

  if (action) return runAction(action, target, event);
  const updateButton = target.closest("[data-update]");
  if (updateButton) return updateAction(updateButton.dataset.update, updateButton);
  const settingsTab = target.closest("[data-settings-tab]");
  if (settingsTab) return openSettings(settingsTab.dataset.settingsTab);
  const gotoSettings = target.closest("[data-goto-settings]");
  if (gotoSettings) {
    event.preventDefault();
    return openSettings(gotoSettings.dataset.gotoSettings);
  }
  if (target.closest("[data-fold]")) {
    const key = target.closest("[data-fold]").dataset.fold;
    S.folded[key] = !S.folded[key];
    localStorage.setItem("folded", JSON.stringify(S.folded));
    return renderSidebar();
  }
  const layout = target.closest("[data-layout]");
  if (layout) return setLayout(layout.dataset.layout);
  const project = target.closest("[data-project]");
  if (project) return openProject(project.dataset.project, project.dataset.goto ?? (S.view === "projects" ? "board" : undefined));
  const view = target.closest("[data-view]");
  if (view) {
    if (view.dataset.view === "board") S.filter = { label: null, module: null };
    return setView(view.dataset.view);
  }
  const module = target.closest("[data-module]");
  if (module && !target.closest("input")) {
    S.filter = { label: null, module: module.dataset.module };
    return setView("board");
  }
  const label = target.closest("[data-label]");
  if (label) {
    S.filter = { module: null, label: label.dataset.label };
    return setView("board");
  }
  if (inPanel) return panelClick(target);
  const swatch = target.closest("[data-color]");
  if (swatch) return swatchClick(swatch);
  if (taskNode) return selectTask(taskNode.dataset.task);
});

async function runAction(action, target, event) {
  const id = S.selectedId;
  switch (action) {
    case "new-task": return newTaskDialog();
    case "new-project": return newProjectDialog();
    case "search": return openPalette();
    case "close-panel": await flushPending(); S.selectedId = null; return render();
    case "filter-menu": return filterMenu(target.closest("button"));
    case "clear-module": S.filter.module = null; return render();
    case "clear-label": S.filter.label = null; return render();
    case "new-lane": return newLane();
    case "lane-menu": return laneMenu(target.closest("button"), target.closest("[data-lane]").dataset.lane);
    case "lane-add": return inlineAdd(target.closest("[data-lane]"));
    case "task-menu": return taskMenu(target.closest("button"), id);
    case "pin-task": return togglePin("task", id);
    case "clear-due": return updateTask(id, { due_date: null });
    case "pin-module": return togglePin("module", target.closest("[data-module-row]").dataset.moduleRow);
    case "delete-module": {
      const m = moduleById(target.closest("[data-module-row]").dataset.moduleRow);
      if (await confirmDialog(`Delete ${m.name}?`, "Its work items stay, without a module.", "Delete")) {
        await api("delete_module", { id: m.id });
        await loadProject();
      }
      return;
    }
    case "delete-label": {
      const l = labelById(target.closest("[data-label-row]").dataset.labelRow);
      if (await confirmDialog(`Delete the label ${l.name}?`, "It comes off every work item that has it.", "Delete")) {
        await api("delete_label", { id: l.id });
        await loadProject();
      }
      return;
    }
    case "restore-task": return restoreTask(target.closest("[data-task-row]").dataset.taskRow);
    case "delete-task": return deleteTask(target.closest("[data-task-row]").dataset.taskRow);
    case "project-up":
    case "project-down": {
      const row = target.closest("[data-project-row]").dataset.projectRow;
      const index = S.allProjects.findIndex((p) => p.id === row);
      await api("move_project", { id: row, index: index + (action === "project-up" ? -1 : 1) });
      return reload().then(() => setView("projects"));
    }
    case "project-archive": return archiveProject(target.closest("[data-project-row]").dataset.projectRow).then(() => setView("projects"));
    case "project-restore": {
      await api("set_project_archived", { id: target.closest("[data-project-row]").dataset.projectRow, archived: false });
      return reload().then(() => setView("projects"));
    }
    case "open-settings": return openSettings();
    case "terminal-update": return setTerminalCommand(true);
    case "pick-project-icon": {
      const p = project();
      if (!p) return;
      return openEmojiPicker(target.closest("[data-action]"), p.icon, (icon) => saveProject({ icon }));
    }
    case "check-updates": return checkForUpdate(true);
    case "close-settings": return closeSettings();
    case "reset-sidebar":
      localStorage.removeItem("sidebarWidth");
      document.documentElement.style.removeProperty("--sidebar-width");
      return;
    case "copy-path":
      await navigator.clipboard.writeText(S.info?.path ?? "");
      return toast("Copied.");
    case "copy-mcp":
      await navigator.clipboard.writeText(`claude mcp add laneboard -- "${S.info?.exe ?? "Laneboard.exe"}" mcp`);
      return toast("Copied.");
    case "open-releases":
      return invoke("open_link", { url: "https://github.com/illbrain/laneboard/releases" }).catch((error) => toast(String(error), true));
    case "back-up-now": {
      const backup = await api("back_up_now").catch(() => null);
      if (backup) toast("Backed up.");
      return loadBackups();
    }
    case "open-backups": return invoke("open_backups_folder").catch((error) => toast(String(error), true));
    case "restore-backup": return restoreBackup(target.closest("[data-backup]").dataset.backup);
    case "export-all": return exportData();
    case "export-project": return exportData(S.projectId);
    case "import": return importData();
    case "archive-project": return archiveProject(S.projectId);
    case "delete-project": {
      const p = project();
      const answer = await promptDialog(`Delete ${p.name} for good?`, [{ name: "name", label: "Type its name", placeholder: p.name }], "Delete");
      if (!answer) return;
      if (answer.name.trim() !== p.name) return toast("The name didn't match; nothing was deleted.", true);
      await api("delete_project", { id: p.id });
      return reload();
    }
    case "theme-clear": return saveProject({ theme_colors: [] });
    case "lane-up":
    case "lane-down": {
      const laneId = target.closest("[data-lane-row]").dataset.laneRow;
      const index = S.lanes.findIndex((l) => l.id === laneId);
      return moveLane(laneId, index + (action === "lane-up" ? -1 : 1));
    }
    case "lane-delete": return deleteLane(target.closest("[data-lane-row]").dataset.laneRow);
  }
}

function inlineAdd(laneNode) {
  const cards = $(".lane-cards", laneNode);
  if ($(".lane-add", laneNode)) return $(".lane-add input", laneNode).focus();
  cards.insertAdjacentHTML("beforebegin", `<div class="lane-add"><input class="field" placeholder="Title, then Enter"></div>`);
  const input = $(".lane-add input", laneNode);
  input.focus();
  input.onkeydown = async (event) => {
    if (event.key === "Escape") { event.stopPropagation(); input.parentElement.remove(); }
    if (event.key === "Enter" && input.value.trim()) {
      const title = input.value;
      input.value = "";
      await api("create_task", { lane_id: laneNode.dataset.lane, title, at_top: P.newAtTop });
      S.tasks = await api("tasks", { project_id: S.projectId });
      const keep = document.activeElement === input;
      render();
      if (keep) inlineAdd(document.querySelector(`.lane[data-lane="${laneNode.dataset.lane}"]`));
    }
  };
  input.onblur = () => setTimeout(() => !input.value && input.parentElement?.remove(), 150);
}

async function panelClick(target) {
  const tab = target.closest("[data-tab]");
  if (tab) {
    await flushPending();
    S.panelTab = tab.dataset.tab;
    return renderPanel();
  }
  const pick = target.closest("[data-toggle-label]");
  if (pick) {
    const task = taskById(S.selectedId);
    const id = pick.dataset.toggleLabel;
    const ids = task.label_ids.includes(id) ? task.label_ids.filter((l) => l !== id) : [...task.label_ids, id];
    const saved = await api("set_task_labels", { task_id: task.id, label_ids: ids });
    replaceTask(saved);
    return render();
  }
}

function swatchClick(swatch) {
  const row = swatch.closest("[data-label-row]");
  if (row) {
    const label = labelById(row.dataset.labelRow);
    return api("update_label", { label: { ...label, color: swatch.dataset.color } }).then(loadProject);
  }
  if (swatch.closest("[data-project-color]")) return saveProject({ color: swatch.dataset.color });
}

async function saveProject(changes) {
  const p = project();
  if (!p) return;
  try {
    await api("update_project", { project: { ...p, ...changes } });
  } catch {
    // shown as a toast
  }
  await reload();
}

document.addEventListener("input", (event) => {
  const target = event.target;
  if (target.matches("#panel [data-title]")) {
    editText("title", target.value.replace(/\n/g, " "));
    growTitle();
  } else if (target.matches("[data-project-field=theme_intensity]")) {
    document.documentElement.style.setProperty("--theme-strength", String(target.value / 100));
  }
});

document.addEventListener("change", async (event) => {
  const target = event.target;
  if (target.dataset.pref) {
    const kind = target.dataset.kind;
    const value = target.type === "checkbox" ? target.checked
      : kind === "bool" ? target.value === "true"
      : kind === "number" ? Number(target.value)
      : target.value;
    return setPref(target.dataset.pref, value);
  }
  if ("terminal" in target.dataset) return setTerminalCommand(target.checked);
  if (target.dataset.setting) {
    const value = target.type === "checkbox" ? target.checked : target.value;
    const settings = { ...(S.settings ?? {}), [target.dataset.setting]: value };
    try {
      S.settings = await invoke("set_settings", { settings });
      applyBackdrop();
    } catch (error) {
      toast(String(error), true);
      if (target.type === "checkbox") target.checked = !target.checked;
      else target.value = S.settings?.[target.dataset.setting] ?? target.value;
    }
    return;
  }
  const id = S.selectedId;
  if (target.matches("#panel [data-prop]")) {
    const prop = target.dataset.prop;
    if (prop === "lane") return moveTask(id, target.value, 0);
    if (prop === "priority") return updateTask(id, { priority: target.value });
    if (prop === "kind") return updateTask(id, { kind: target.value });
    if (prop === "due_date") return updateTask(id, { due_date: target.value || null });
    if (prop === "module") return updateTask(id, { module_id: target.value || null });
  }
  const field = target.dataset.projectField;
  if (field) {
    const value = field === "theme_intensity" ? Number(target.value) : field === "key" ? target.value.trim().toUpperCase() : target.value;
    return saveProject({ [field]: value });
  }
  if (target.dataset.themeIndex !== undefined) {
    const p = project();
    const colors = [...(p.theme_colors ?? [])];
    const index = Math.min(Number(target.dataset.themeIndex), colors.length);
    colors[index] = target.value;
    return saveProject({ theme_colors: colors.slice(0, 3) });
  }
  const moduleRow = target.closest("[data-module-row]");
  if (moduleRow) {
    const m = moduleById(moduleRow.dataset.moduleRow);
    const changes = target.matches("[data-module-name]") ? { name: target.value } : { description: target.value };
    await api("update_module", { module: { ...m, ...changes } }).catch(() => {});
    return loadProject();
  }
  const labelRow = target.closest("[data-label-row]");
  if (labelRow && target.matches("[data-label-name]")) {
    await api("update_label", { label: { ...labelById(labelRow.dataset.labelRow), name: target.value } }).catch(() => {});
    return loadProject();
  }
  const laneRow = target.closest("[data-lane-row]");
  if (laneRow) {
    const laneId = laneRow.dataset.laneRow;
    if (target.matches("[data-lane-name]")) await api("rename_lane", { id: laneId, name: target.value }).catch(() => {});
    if (target.matches("[data-lane-status]")) await api("set_lane_status", { id: laneId, status: target.value }).catch(() => {});
    return loadProject();
  }
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-form]");
  if (!form) return;
  event.preventDefault();
  const name = form.elements.name.value.trim();
  if (!name) return;
  try {
    if (form.dataset.form === "new-module") await api("create_module", { project_id: S.projectId, name, description: "" });
    if (form.dataset.form === "new-label") {
      const used = new Set(S.labels.map((l) => l.color));
      const color = Object.keys(COLORS).find((c) => !used.has(c)) ?? "blue";
      await api("create_label", { project_id: S.projectId, name, color });
    }
    await loadProject();
    $(`[data-form="${form.dataset.form}"] input`)?.focus();
  } catch {
    // shown as a toast
  }
});

document.addEventListener("focusout", (event) => {
  if (event.target.matches("#panel [data-title]")) flushPending();
});

document.addEventListener("contextmenu", (event) => {
  if (isTyping(event.target)) return;
  event.preventDefault();
  const task = event.target.closest("[data-task]");
  if (task && !event.target.closest("#panel")) {
    selectTask(task.dataset.task);
    return taskMenu({ x: event.clientX, y: event.clientY }, task.dataset.task);
  }
  const project = event.target.closest("[data-project], [data-project-menu]");
  if (project) return projectMenu({ x: event.clientX, y: event.clientY }, project.dataset.project ?? S.projectId);
  const lane = event.target.closest(".lane-head");
  if (lane) return laneMenu({ x: event.clientX, y: event.clientY }, lane.closest("[data-lane]").dataset.lane);
});

// ---------------------------------------------------------------- keyboard

document.addEventListener("keydown", (event) => {
  const ctrl = event.ctrlKey || event.metaKey;
  const key = event.key;
  const typing = isTyping(event.target);

  if (key === "Escape") {
    if (closeEmojiPicker() || closeMenu() || closeOverlay()) return event.preventDefault();
    if (typing && event.target.closest("#panel")) {
      event.target.blur();
      return;
    }
    if (S.selectedId) {
      flushPending();
      S.selectedId = null;
      return render();
    }
    if (S.view === "app-settings") closeSettings();
    return;
  }
  if (!$("#overlay").hidden) return;

  if (key === "Enter" && !event.shiftKey && event.target.matches("#panel [data-title]")) {
    event.preventDefault();
    event.target.blur();
    return;
  }

  const id = S.selectedId;
  const shortcuts = [
    [ctrl && !event.shiftKey && key.toLowerCase() === "k", () => openPalette()],
    [ctrl && !event.shiftKey && key.toLowerCase() === "n", () => newTaskDialog()],
    [ctrl && event.shiftKey && key.toLowerCase() === "n", () => newProjectDialog()],
    [ctrl && !event.shiftKey && key.toLowerCase() === "p", () => setView("projects")],
    [ctrl && key === ",", () => (S.view === "app-settings" ? closeSettings() : openSettings())],
    [ctrl && key === "\\", () => toggleSidebar()],
    [ctrl && event.shiftKey && key.toLowerCase() === "l", () => setLayout(S.layout === "kanban" ? "list" : "kanban")],
    [ctrl && event.altKey && key === "ArrowRight", () => stepProject(1)],
    [ctrl && event.altKey && key === "ArrowLeft", () => stepProject(-1)],
    [ctrl && !event.altKey && /^[1-9]$/.test(key), () => openProject(S.projects[Number(key) - 1]?.id)],
    [ctrl && key === "Enter" && id && !event.target.closest("[data-notes]"), () => markDone(id)],
    [ctrl && key === "]" && id, () => moveTaskBy(id, 1)],
    [ctrl && key === "[" && id, () => moveTaskBy(id, -1)],
    [ctrl && event.shiftKey && key.toLowerCase() === "a" && id && !typing, () => archiveTask(id)],
    [key === "F2" && id, () => selectTask(id, { focusTitle: true })],
    [!typing && !ctrl && key.startsWith("Arrow") && S.view === "board", () => moveSelection(key)],
    [!typing && key === "Delete" && id, () => deleteTask(id)],
  ];
  const hit = shortcuts.find(([when]) => when);
  if (hit) {
    event.preventDefault();
    hit[1]();
  }
});

function moveSelection(key) {
  const tasks = visibleTasks();
  const current = taskById(S.selectedId);
  if (!current) return tasks[0] && selectTask(tasks[0].id);
  const shown = boardLanes();
  const lanes = shown.map((lane) => tasks.filter((t) => t.lane_id === lane.id));
  let laneIndex = shown.findIndex((l) => l.id === current.lane_id);
  if (laneIndex < 0) return;
  let row = lanes[laneIndex].findIndex((t) => t.id === current.id);
  const list = S.layout === "list";
  if ((key === "ArrowDown" && !list) || (key === "ArrowDown" && list && row < lanes[laneIndex].length - 1)) row = Math.min(row + 1, lanes[laneIndex].length - 1);
  else if (key === "ArrowUp" && row > 0) row -= 1;
  else if (key === "ArrowRight" || (list && key === "ArrowDown")) {
    for (let i = laneIndex + 1; i < lanes.length; i++) if (lanes[i].length) { laneIndex = i; row = list ? 0 : Math.min(row, lanes[i].length - 1); break; }
  } else if (key === "ArrowLeft" || (list && key === "ArrowUp")) {
    for (let i = laneIndex - 1; i >= 0; i--) if (lanes[i].length) { laneIndex = i; row = list ? lanes[i].length - 1 : Math.min(row, lanes[i].length - 1); break; }
  }
  const next = lanes[laneIndex][row];
  if (next) {
    selectTask(next.id);
    document.querySelector(`#page [data-task="${next.id}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

// ---------------------------------------------------------------- drag and drop on the board

let drag = null;

document.addEventListener("dragstart", (event) => {
  const card = event.target.closest?.(".card[data-task]");
  if (!card) return;
  drag = { id: card.dataset.task };
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", taskKey(taskById(drag.id)));
  requestAnimationFrame(() => card.classList.add("dragging"));
});

document.addEventListener("dragover", (event) => {
  if (!drag) return;
  // Near the board's left or right edge, scroll it so lanes out of view can be reached.
  const board = $(".board");
  if (board) {
    const rect = board.getBoundingClientRect();
    if (event.clientX < rect.left + 60) board.scrollLeft -= 18;
    else if (event.clientX > rect.right - 60) board.scrollLeft += 18;
  }
  const lane = event.target.closest(".lane");
  document.querySelectorAll(".lane.drop-target").forEach((l) => l !== lane && l.classList.remove("drop-target"));
  if (!lane) return;
  event.preventDefault();
  lane.classList.add("drop-target");
  const cards = [...lane.querySelectorAll(".card[data-task]")].filter((c) => c.dataset.task !== drag.id);
  const before = cards.find((c) => {
    const rect = c.getBoundingClientRect();
    return event.clientY < rect.top + rect.height / 2;
  });
  drag.laneId = lane.dataset.lane;
  drag.index = before ? cards.indexOf(before) : cards.length;
  let line = $(".drop-line");
  if (!line) {
    line = document.createElement("div");
    line.className = "drop-line";
  }
  const list = $(".lane-cards", lane);
  if (before) list.insertBefore(line, before);
  else list.appendChild(line);
});

document.addEventListener("drop", (event) => {
  if (!drag?.laneId) return;
  event.preventDefault();
  const { id, laneId, index } = drag;
  endDrag();
  const task = taskById(id);
  const tasksInLane = S.tasks.filter((t) => t.lane_id === laneId && t.id !== id);
  // A filtered board shows only some cards: place the task before the same card in the full lane.
  const shown = [...document.querySelectorAll(`.lane[data-lane="${laneId}"] .card[data-task]`)].map((c) => c.dataset.task).filter((t) => t !== id);
  const anchor = shown[index];
  const fullIndex = anchor ? tasksInLane.findIndex((t) => t.id === anchor) : tasksInLane.length;
  if (task.lane_id === laneId && S.tasks.filter((t) => t.lane_id === laneId).findIndex((t) => t.id === id) === fullIndex) return;
  moveTask(id, laneId, Math.max(0, fullIndex));
});

document.addEventListener("dragend", endDrag);

function endDrag() {
  drag = null;
  $(".drop-line")?.remove();
  document.querySelectorAll(".dragging, .drop-target").forEach((n) => n.classList.remove("dragging", "drop-target"));
}

// ---------------------------------------------------------------- sidebar width

// The notes' formatting bar: mousedown, not click, so the editor keeps its focus and selection.
document.addEventListener("mousedown", (event) => {
  const button = event.target.closest?.("[data-format]");
  if (!button || !S.notesView) return;
  event.preventDefault();
  format[button.dataset.format](S.notesView);
});

$("#sidebar-edge").addEventListener("pointerdown", (event) => {
  const edge = event.currentTarget;
  edge.setPointerCapture(event.pointerId);
  const move = (e2) => {
    const width = Math.max(210, Math.min(320, e2.clientX));
    document.documentElement.style.setProperty("--sidebar-width", `${width}px`);
    localStorage.setItem("sidebarWidth", String(width));
  };
  edge.addEventListener("pointermove", move);
  edge.addEventListener("pointerup", () => edge.removeEventListener("pointermove", move), { once: true });
});

// ---------------------------------------------------------------- start

(async function start() {
  const width = localStorage.getItem("sidebarWidth");
  if (width) document.documentElement.style.setProperty("--sidebar-width", `${width}px`);
  S.info = await invoke("store_info");
  S.settings = await invoke("get_settings").catch(() => null);
  applyBackdrop();
  if (P.launch !== "last") S.view = P.launch;
  await reload();
  // Another connection (the command, an agent over MCP) changed the data: show it.
  await tauri.event.listen("store-changed", () => reload());
  window.addEventListener("beforeunload", () => flushPending());
  setTimeout(() => checkForUpdate(false), 3000);
})();
