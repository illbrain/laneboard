// Builds ../../ui/vendor/codemirror.js from entry.js and writes the licenses of every package in
// it to ../../ui/vendor/codemirror.LICENSES.txt. CI runs this and fails if the result differs from
// what is committed, so the file in the app is exactly what package-lock.json names.
import { build } from "esbuild";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const out = "../../ui/vendor";
const result = await build({
  entryPoints: ["entry.js"],
  bundle: true,
  minify: true,
  format: "esm",
  legalComments: "none",
  metafile: true,
  outfile: `${out}/codemirror.js`,
});

const packages = [...new Set(Object.keys(result.metafile.inputs)
  .map((input) => /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(input)?.[1])
  .filter(Boolean))].sort();
const notices = packages.map((name) => {
  const folder = `node_modules/${name}`;
  const { version, license } = JSON.parse(readFileSync(`${folder}/package.json`, "utf8"));
  const file = readdirSync(folder).find((f) => /^licen[cs]e/i.test(f));
  const text = file ? readFileSync(`${folder}/${file}`, "utf8").trim() : `License: ${license}`;
  return `${name} ${version} (${license})\n\n${text}`;
});
writeFileSync(
  `${out}/codemirror.LICENSES.txt`,
  `codemirror.js bundles these packages, built by desktop/vendor/codemirror/build.mjs.\n\n${notices.join(`\n\n${"-".repeat(72)}\n\n`)}\n`,
);
console.log(`codemirror.js: ${packages.length} packages`);
