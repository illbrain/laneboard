// Checks the desktop window in a real browser against `laneboard-preview`: clicks through the
// everyday actions, confirms each through the `laneboard` command, then takes light and dark
// shots of every page. Needs Node and Playwright (`npm i playwright`).
//
//   cargo run -- /tmp/ob-check.sqlite &          (in desktop/preview, a store in /tmp)
//   node check.mjs /tmp/ob-check.sqlite [shots]   (imports samples/sample-data.json first)
//
// CHROME=<path> picks the browser; LANEBOARD=<path> the command (default: core's debug build).

import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const store = process.argv[2];
const out = process.argv[3] ?? "/tmp/Laneboard-desktop-shots";
if (!store) throw new Error("usage: node check.mjs <store> [shots folder]");
mkdirSync(out, { recursive: true });
const command = process.env.LANEBOARD ?? `${root}core/target/debug/laneboard`;
const cli = (...args) => JSON.parse(execFileSync(command, ["--store", store, ...args]).toString());
const base = "http://127.0.0.1:1420/";
await fetch(`${base}invoke/__import_samples`, { method: "POST", body: "{}" });
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const errors = [];
let failed = 0;
const check = (name, ok) => {
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
};

// Everyday actions.
{
const page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("dialog", (d) => d.accept());
await page.goto(base);
await page.waitForSelector(".card");

// Title edit, saved on Enter.
await page.click('.card:has-text("Markdown preview in task notes")');
await page.fill("#panel [data-title]", "Markdown preview in notes");
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
check("title saved", cli("show", "OB-4").title === "Markdown preview in notes");

// Notes edit in place (live preview): typed as Markdown, saved after the 2 s pause; lines
// without the cursor show formatted, and their checkboxes tick with a click.
const notes = "#panel .notes-editor .cm-content";
await page.click(notes);
await page.keyboard.press("Control+A");
await page.keyboard.insertText("## Plan\n- [ ] first\n- [x] second\n\nSee **bold** and [site](https://example.com).");
await page.waitForTimeout(2400);
check("notes saved after pause", cli("show", "OB-4").notes.startsWith("## Plan\n- [ ] first"));
const shown = async (selector) => page.locator(`#panel .notes-editor ${selector}`).first().innerText().catch(() => "");
check("the cursor's line shows Markdown", (await shown(".cm-link-source")).includes("(https://example.com)"));
await page.click("#panel .panel-head");
check("other lines show formatted", (await shown(".cm-h2")) === "Plan" && (await shown(".cm-link")) === "site" && (await shown(".cm-strong")) === "bold");
await page.click("#panel .notes-editor .cm-check >> nth=0");
await page.waitForTimeout(2400);
check("checkbox toggled", cli("show", "OB-4").notes.includes("- [x] first"));
// Return continues a list; Ctrl+B wraps; Ctrl+Z undoes.
await page.click(notes);
await page.keyboard.press("Control+End");
await page.keyboard.insertText("\n- [ ] third");
await page.keyboard.press("Enter");
await page.keyboard.insertText("fourth ");
await page.keyboard.press("Control+B");
await page.keyboard.insertText("now");
await page.waitForTimeout(700); // edits closer together undo as one
await page.keyboard.press("Control+End");
await page.keyboard.insertText(" oops");
await page.keyboard.press("Control+Z");
await page.click("#panel .panel-head");
await page.waitForTimeout(300);
check("lists continue, Ctrl+B and undo work", cli("show", "OB-4").notes.endsWith("- [ ] third\n- [ ] fourth **now**"));
// The formatting bar turns the cursor's line into a checklist item, a bullet, and back.
await page.click(notes);
await page.keyboard.press("Control+End");
await page.keyboard.insertText("\n\nBuy milk");
await page.click("#panel [data-format=checklist]");
const lastLine = async () => (await page.evaluate(async () => {
  const { EditorView } = await import("./vendor/codemirror.js");
  return EditorView.findFromDOM(document.querySelector("#panel .notes-editor")).state.doc.toString();
})).split("\n").at(-1);
const checklist = await lastLine();
await page.click("#panel [data-format=list]");
const bullet = await lastLine();
await page.keyboard.press("Control+Shift+9");
const again = await lastLine();
await page.click("#panel [data-format=checklist]");
check("the bar makes checklists and lists", checklist === "- [ ] Buy milk" && bullet === "- Buy milk" && again === "- [ ] Buy milk" && (await lastLine()) === "Buy milk");
await page.click("#panel .panel-head");
await page.screenshot({ path: `${out}/notes.png` });

// History shows the edits.
await page.click("[data-tab=history]");
await page.waitForTimeout(300);
const history = await page.textContent("#panel .history");
check("history lists title change", history.includes("Markdown preview in notes"));
await page.screenshot({ path: `${out}/history-edits.png` });
await page.click("[data-tab=details]");

// Priority via the panel.
await page.selectOption("#panel [data-prop=priority]", "high");
await page.waitForTimeout(300);
check("priority saved", cli("show", "OB-4").priority === "high");

// Ctrl+] moves a lane right; Ctrl+Enter marks done.
await page.keyboard.press("Escape");
await page.click('.card:has-text("Markdown preview in notes")');
await page.keyboard.press("Control+]");
await page.waitForTimeout(300);
check("Ctrl+] moved to To Do", cli("show", "OB-4").status === "todo");
await page.keyboard.press("Control+Enter");
await page.waitForTimeout(300);
check("Ctrl+Enter done", cli("show", "OB-4").status === "done");

await page.keyboard.press("Escape");
// Drag OB-1 from Backlog to In Progress.
await page.dragAndDrop('.card:has-text("Command palette with")', '.lane:has(.lane-head:has-text("In Progress")) .lane-cards');
await page.waitForTimeout(400);
check("drag to In Progress", cli("show", "OB-1").status === "doing");

// Inline add in Backlog.
await page.click('.lane:has(.lane-head:has-text("Backlog")) [data-action=lane-add]');
await page.keyboard.type("Inline added item");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
check("inline add", cli("search", "Inline added").tasks?.length > 0 || JSON.stringify(cli("search", "Inline added")).includes("Inline added"));

// Archive and restore.
await page.click('.card:has-text("Inline added item")');
await page.keyboard.press("Control+Shift+A");
await page.waitForTimeout(400);
check("archived leaves board", !(await page.isVisible('.card:has-text("Inline added item")')));
await page.click(".nav-item[data-view=archived]");
await page.click('[data-task-row]:has-text("Inline added item") [data-action=restore-task]');
await page.waitForTimeout(300);
await page.click(".nav-item[data-view=board]");
check("restored", await page.isVisible('.card:has-text("Inline added item")'));

// An agent adds a task through the command: the window shows it within a second or two.
cli("add", "OB", "Added by an agent", "--status", "doing");
await page.waitForTimeout(2200);
check("agent change appears", await page.isVisible('.card:has-text("Added by an agent")'));

// Settings: open with Ctrl+,, and options take effect at once.
await page.keyboard.press("Escape");
await page.keyboard.press("Control+,");
await page.click("[data-settings-tab=board]");
await page.uncheck('[data-pref="showBacklog"]');
await page.keyboard.press("Escape");
check("Settings hides the Backlog column", !(await page.isVisible('.lane-head:has-text("Backlog")')));
await page.keyboard.press("Control+,");
await page.check('[data-pref="showBacklog"]');
await page.click("[data-settings-tab=appearance]");
await page.selectOption('[data-pref="theme"]', "dark");
check("Settings switches to dark", (await page.getAttribute("html", "data-theme")) === "dark");
check("Mica waits for Windows 11", await page.isDisabled('[data-setting="backdrop"]') && !(await page.evaluate(() => document.documentElement.classList.contains("mica"))));
await page.selectOption('[data-pref="theme"]', "system");
await page.click("[data-settings-tab=data]");
await page.uncheck('[data-setting="automatic_backups"]');
await page.waitForTimeout(200);
const saved = await page.evaluate(() => window.__TAURI__.core.invoke("get_settings"));
check("automatic backups can be turned off", saved.automatic_backups === false);
await page.check('[data-setting="automatic_backups"]');
await page.click("[data-settings-tab=agents]");
await page.check("[data-terminal]");
check("the laneboard command can be put on the PATH", await page.isChecked("[data-terminal]"));
await page.uncheck("[data-terminal]");
await page.click("[data-settings-tab=about]");
await page.click('[data-action="check-updates"]');
await page.waitForSelector("#update:not([hidden])");
check("a newer release shows with its notes", (await page.textContent("#update")).includes("9.9.9 is available"));
await page.screenshot({ path: `${out}/update.png` });
await page.click('#update [data-update="later"] >> nth=1');
check("Later hides the update notice", await page.isHidden("#update"));
await page.click("[data-settings-tab=data]");
await page.screenshot({ path: `${out}/settings.png` });

// Backups: make one, change the data through the command, restore, and the change is gone.
await page.click("[data-action=back-up-now]");
await page.waitForSelector('#backups .row:has-text("Made by hand")');
check("back up now lists the backup", (await page.locator("#backups [data-backup]").count()) >= 1);
cli("add", "OB", "Gone after restore");
await page.click('#backups .row:has-text("Made by hand") [data-action=restore-backup]');
await page.click("#overlay [data-ok]");
await page.waitForTimeout(600);
check("restore brings the data back", !JSON.stringify(cli("search", "Gone after restore")).includes("Gone after restore"));
check("restore was backed up first", await page.isVisible('#backups .row:has-text("Before a restore")'));
await page.screenshot({ path: `${out}/backups.png` });
await page.keyboard.press("Escape");

// Project switching with Ctrl+2 and back.
await page.keyboard.press("Control+2");
await page.waitForTimeout(300);
const second = await page.textContent(".project-head .name");
await page.keyboard.press("Control+1");
await page.waitForTimeout(300);
check(`Ctrl+2 switched (${second})`, second !== (await page.textContent(".project-head .name")));

// New project.
await page.keyboard.press("Control+Shift+N");
await page.fill("[name=name]", "Windows Port");
await page.waitForTimeout(300);
const key = await page.inputValue("[name=key]");
// Emoji picker: search, arrows, Enter.
await page.click("[data-new-icon]");
await page.keyboard.type("rocket");
await page.screenshot({ path: `${out}/emoji-picker.png` });
await page.keyboard.press("Enter");
check("the emoji picker picks by search and Enter", (await page.inputValue("[name=icon]")) === "🚀");
await page.click("button:has-text('Create')");
await page.waitForTimeout(500);
check(`new project (key ${key})`, (await page.textContent(".project-head .name")) === "Windows Port");
const iconOf = async (name) =>
  (await page.evaluate(() => window.__TAURI__.core.invoke("store", { method: "projects", args: { include_archived: true } }))).find((p) => p.name === name)?.icon;
const made = { icon: await iconOf("Windows Port") };
check("its icon is saved", made?.icon === "🚀");
await page.screenshot({ path: `${out}/new-project.png` });
// The sidebar's project icon opens the picker too; Recent shows the rocket; arrows move.
await page.click(".project-head [data-action=pick-project-icon]");
check("Recent remembers picked emoji", (await page.textContent("#emoji-picker .emoji-grid")).includes("🚀"));
await page.click('#emoji-picker [data-emoji-group="Nature"]');
await page.keyboard.press("ArrowRight");
await page.keyboard.press("ArrowDown");
const chosen = await page.getAttribute("#emoji-picker .emoji-grid .on", "data-emoji");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
check(`arrows choose another emoji (${chosen})`, (await iconOf("Windows Port")) === chosen);
await page.click(".project-head [data-action=pick-project-icon]");
await page.keyboard.press("Escape");
check("Esc closes the picker", await page.isHidden("#emoji-picker"));

  await page.close();
}

// Light and dark shots of every page.
for (const scheme of ["light", "dark"]) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 860 }, colorScheme: scheme });
  page.on("pageerror", (e) => errors.push(`${scheme} pageerror: ${e.message}`));
  await page.goto(base);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector(".card");
  const shot = (name) => page.screenshot({ path: `${out}/${name}-${scheme}.png` });
  await shot("board");
  await page.click(".card >> nth=2");
  await page.waitForSelector("#panel:not([hidden])");
  await shot("panel");
  await page.click("[data-tab=history]");
  await page.waitForTimeout(200);
  await shot("history");
  await page.click("[data-tab=details]");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("bug");
  await page.waitForTimeout(300);
  await shot("search");
  await page.keyboard.press("Escape");
  await page.click("[data-layout=list]");
  await shot("list");
  await page.click("[data-layout=kanban]");
  await page.keyboard.press("Control+n");
  await page.keyboard.type("Test from snap");
  await shot("newtask");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await shot("created");
  await page.click(".nav-item[data-view=overview]");
  await shot("overview");
  await page.click(".nav-item[data-view=settings]");
  await shot("settings");
  await page.click(".nav-item[data-view=labels]");
  await shot("labels");
  await page.click("[data-view=projects]");
  await shot("projects");
  await page.close();
}
for (const error of errors) console.log(`FAIL ${error}`);
console.log(failed || errors.length ? `${failed + errors.length} failed` : `all passed; shots in ${out}`);
await browser.close();
process.exit(failed || errors.length ? 1 : 0);
