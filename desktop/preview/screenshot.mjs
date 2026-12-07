// Makes the README's screenshots: fills a fresh store with a few believable projects through the
// preview, then shoots the board with a work item open, light and dark.
//
//   cargo run -- /tmp/ob-shot/store.sqlite &      (in desktop/preview, an empty store in /tmp)
//   node screenshot.mjs                            (writes docs/screenshot-light.png and -dark.png)
//
// CHROME=<path> picks the browser.

import { chromium } from "playwright";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const base = "http://127.0.0.1:1420/";

async function store(method, args = {}) {
  const response = await fetch(`${base}invoke/store`, { method: "POST", body: JSON.stringify({ method, args }) });
  const reply = await response.json();
  if ("error" in reply) throw new Error(`${method}: ${reply.error}`);
  return reply.ok;
}

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

if ((await store("projects", { include_archived: true })).length) {
  throw new Error("Use an empty store: the screenshot fills it with its own projects.");
}

async function project(name, key, icon, color, themeColors) {
  return store("create_project_from", {
    draft: { name, key, icon, color, theme_colors: themeColors, theme_mode: "auto", theme_intensity: 55, theme_grain: 0 },
  });
}

const web = await project("Website Relaunch", "WEB", "🌐", "indigo", ["#7B6CF6", "#C86DD7", "#5B8DEF"]);
await project("Home", "HOME", "🏠", "orange", []);
await project("Japanese", "JP", "🗾", "red", []);
await project("Book Club", "BOOK", "📚", "teal", []);

const lanes = await store("lanes", { project_id: web.id });
const lane = (status, nth = 0) => lanes.filter((l) => l.status === status)[nth].id;

const labels = {};
for (const [name, color] of [["Design", "pink"], ["Bug", "red"], ["Content", "teal"], ["Performance", "orange"]]) {
  labels[name] = (await store("create_label", { project_id: web.id, name, color })).id;
}
const modules = {};
for (const name of ["Launch", "Blog"]) {
  modules[name] = (await store("create_module", { project_id: web.id, name, description: "" })).id;
}

const items = [
  // lane, title, kind, priority, labels, module, due
  [lane("backlog"), "Dark mode for the whole site", "feature", "low", ["Design"], null, null],
  [lane("backlog"), "Newsletter sign-up in the footer", "feature", "none", ["Content"], "Blog", null],
  [lane("backlog"), "Compress hero images", "improvement", "medium", ["Performance"], "Launch", null],
  [lane("todo"), "Write the About page", "task", "medium", ["Content"], "Launch", day(4)],
  [lane("todo"), "Fix the menu on small screens", "bug", "urgent", ["Bug", "Design"], "Launch", day(1)],
  [lane("todo"), "Pick a font pairing", "task", "low", ["Design"], null, null],
  [lane("doing"), "New homepage layout", "feature", "high", ["Design"], "Launch", day(2)],
  [lane("doing"), "First three blog posts", "task", "medium", ["Content"], "Blog", day(9)],
  [lane("doing"), "Contact form sends to the wrong address", "bug", "high", ["Bug"], "Launch", day(-1)],
  [lane("done"), "Move the domain to the new host", "task", "medium", [], "Launch", null],
  [lane("done"), "Sitemap and redirects", "improvement", "low", ["Performance"], "Launch", null],
];
let selected = null;
for (const [laneId, title, kind, priority, labelNames, module, due] of [...items].reverse()) {
  let task = await store("create_task", { lane_id: laneId, title, at_top: true });
  task = await store("update_task", {
    task: { ...task, kind, priority, module_id: module ? modules[module] : null, due_date: due },
  });
  if (labelNames.length) {
    task = await store("set_task_labels", { task_id: task.id, label_ids: labelNames.map((n) => labels[n]) });
  }
  if (title === "New homepage layout") selected = task;
}
await store("update_task", {
  task: {
    ...(await store("tasks", { project_id: web.id })).find((t) => t.id === selected.id),
    notes: "Hero with one clear call to action, then three feature cards.\n\n- [x] Wireframe\n- [x] Mobile layout\n- [ ] Final copy from **Content**\n- [ ] Review on a phone\n\nReference: the old homepage's analytics.",
  },
});
await store("pin_item", { kind: "task", item_id: selected.id });

// Date fields follow the browser's language, not the page's: start it in English.
const browser = await chromium.launch({
  args: ["--lang=en-US"],
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
});
for (const scheme of ["light", "dark"]) {
  // Wide enough for the four lanes and the task panel; English dates, like the README.
  const page = await browser.newPage({
    viewport: { width: 1860, height: 900 },
    colorScheme: scheme,
    deviceScaleFactor: 1,
    locale: "en-US",
  });
  await page.goto(base);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector(".card");
  await page.click(`.card[data-task="${selected.id}"]`);
  await page.waitForSelector("#panel .notes-editor .cm-check");
  await page.mouse.move(0, 0);
  await page.screenshot({ path: `${root}docs/screenshot-${scheme}.png` });
  await page.close();
}
await browser.close();
console.log(`wrote ${root}docs/screenshot-light.png and -dark.png`);
