#!/usr/bin/env node
// Writes index/v1.json from the integrations, reviewed.json and revoked.json, and the catalogue in README.md.
//   node tools/build-index.mjs           write both
//   node tools/build-index.mjs --check   fail when either differs from a fresh build (CI)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT, buildIndex, indexText, isMain } from "./lib.mjs";

const START = "<!-- catalogue:start -->";
const END = "<!-- catalogue:end -->";

export function catalogue(index) {
  if (!index.integrations.length) return "No integrations yet.";
  const rows = index.integrations.map(({ manifest: m, reviewed }) => {
    const kind = [m.skills?.length ? "skills" : null, m.server ? "tools" : null].filter(Boolean).join(" + ");
    return `| [${m.name}](integrations/${m.id}/integration.json) | ${m.description} | ${kind} | ${m.publisher.name} | ${reviewed ? "yes" : "no"} |`;
  });
  return ["| Integration | What it does | Kind | Publisher | Reviewed |", "| --- | --- | --- | --- | --- |", ...rows].join("\n");
}

export function readmeWith(readme, index) {
  const a = readme.indexOf(START);
  const b = readme.indexOf(END);
  if (a < 0 || b < a) throw new Error(`README.md needs ${START} and ${END}`);
  return readme.slice(0, a + START.length) + "\n" + catalogue(index) + "\n" + readme.slice(b);
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  // --root <dir>: the tree to build from (CI: the pull request's), with this file's code (CI: the base branch's).
  const root = args.includes("--root") ? resolve(args[args.indexOf("--root") + 1]) : ROOT;
  const index = buildIndex(root);
  const indexPath = join(root, "index", "v1.json");
  const readmePath = join(root, "README.md");
  const wantIndex = indexText(index);
  const wantReadme = readmeWith(readFileSync(readmePath, "utf8"), index);
  if (check) {
    const problems = [];
    let haveIndex = "";
    try {
      haveIndex = readFileSync(indexPath, "utf8");
    } catch {
      // Missing: reported below.
    }
    if (haveIndex !== wantIndex) problems.push("index/v1.json differs from a fresh build: run `npm run build-index` and commit it");
    if (readFileSync(readmePath, "utf8") !== wantReadme) problems.push("README.md's catalogue differs: run `npm run build-index` and commit it");
    if (Buffer.byteLength(wantIndex) > 3 * 1024 * 1024) problems.push("the index is over 3 MB: time for format 2 (split it)");
    for (const p of problems) console.error(`✗ ${p}`);
    process.exit(problems.length ? 1 : 0);
  }
  mkdirSync(join(root, "index"), { recursive: true });
  writeFileSync(indexPath, wantIndex);
  writeFileSync(readmePath, wantReadme);
  console.log(`wrote index/v1.json (${index.integrations.length} integrations, ${index.revoked.length} revoked) and README.md's catalogue`);
}
