#!/usr/bin/env node
// Every check a submission passes (CONTRIBUTING.md lists them in plain words).
//   node tools/check.mjs                         all integrations, with the network checks
//   node tools/check.mjs --offline               without downloading package files
//   node tools/check.mjs --root <dir> --changed <file>   CI: the pull request's tree, and the list of changed paths
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join, relative, resolve, sep } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { ROOT, isMain, readIntegrations, sha256, sha512Integrity } from "./lib.mjs";

/** Licences accepted for an integration: OSI-approved, by SPDX identifier. */
export const OSI_LICENCES = new Set([
  "0BSD", "AFL-3.0", "AGPL-3.0-only", "AGPL-3.0-or-later", "Apache-2.0", "Artistic-2.0", "BSD-2-Clause",
  "BSD-3-Clause", "BSL-1.0", "CDDL-1.0", "EPL-2.0", "EUPL-1.2", "GPL-2.0-only", "GPL-2.0-or-later", "GPL-3.0-only",
  "GPL-3.0-or-later", "ISC", "LGPL-2.1-only", "LGPL-2.1-or-later", "LGPL-3.0-only", "LGPL-3.0-or-later", "MIT",
  "MIT-0", "MPL-2.0", "MS-PL", "NCSA", "OSL-3.0", "PostgreSQL", "UPL-1.0", "Unlicense", "Zlib",
]);

/** Things that look like credentials. A match fails the check; the guide explains how to declare a secret instead. */
export const SECRET_PATTERNS = [
  ["AWS access key", /AKIA[0-9A-Z]{16}/],
  ["GitHub token", /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|github_pat_[A-Za-z0-9_]{40,}/],
  ["Anthropic key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["OpenAI-style key", /\bsk-(proj-)?[A-Za-z0-9]{32,}/],
  ["Slack token", /xox[abposr]-[A-Za-z0-9-]{10,}/],
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Assigned secret", /(api[_-]?key|secret|token|password)["']?\s*[:=]\s*["'][A-Za-z0-9_\-/+=]{24,}["']/i],
];

/** Files a submission may change besides its own folder: the regenerated index and catalogue. */
const GENERATED = new Set(["index/v1.json", "README.md"]);
const NAMES_FILE = "tools/blocked-names.sha256";

let validate;
function schemaValidator(root) {
  if (!validate) {
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    validate = ajv.compile(JSON.parse(readFileSync(join(root, "schema", "integration.v1.json"), "utf8")));
  }
  return validate;
}

/** Every file of a folder, recursively, as paths relative to it. */
function filesIn(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isSymbolicLink()) out.push({ path: p, link: true });
    else if (e.isDirectory()) out.push(...filesIn(p));
    else out.push({ path: p, link: false });
  }
  return out;
}

/** The SHA-256 of each lowercase word in `text`, compared with the blocked names' hashes (names never written here). */
export function blockedWords(text, hashes) {
  if (!hashes.size) return [];
  const words = new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  return [...words].filter((w) => hashes.has(sha256(Buffer.from(w))));
}

export function readBlockedHashes(root) {
  const p = join(root, NAMES_FILE);
  if (!existsSync(p)) return new Set();
  return new Set(
    readFileSync(p, "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => /^[0-9a-f]{64}$/.test(l)),
  );
}

/** The frontmatter of a SKILL.md: `name` and `description` between `---` lines at the top. */
export function skillFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!m) return null;
  const field = (k) => new RegExp(`^${k}:\\s*(.+)$`, "m").exec(m[1])?.[1]?.trim();
  return { name: field("name"), description: field("description") };
}

/** Members of a .tgz (ustar): { name, type, data }. */
export function untar(tgz) {
  const tar = gunzipSync(tgz);
  const out = [];
  for (let off = 0; off + 512 <= tar.length; ) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString("utf8").replace(/\0.*$/s, "");
    const size = parseInt(str(124, 136).trim() || "0", 8);
    const prefix = str(345, 500);
    const name = (prefix ? prefix + "/" : "") + str(0, 100);
    const type = String.fromCharCode(h[156] || 48);
    out.push({ name, type, data: tar.subarray(off + 512, off + 512 + size) });
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

/** What a Node.js tool server's package file must satisfy: no runtime dependencies, no install scripts, its `bin`. */
export function checkPackage(tgz, bin) {
  const problems = [];
  let members;
  try {
    members = untar(tgz);
  } catch (e) {
    return [`the package file is not a gzipped tar: ${e.message}`];
  }
  const pj = members.find((m) => m.name === "package/package.json");
  if (!pj) return ["the package file has no package/package.json"];
  let meta;
  try {
    meta = JSON.parse(pj.data.toString("utf8"));
  } catch {
    return ["package/package.json is not JSON"];
  }
  const deps = Object.keys(meta.dependencies ?? {});
  if (deps.length) problems.push(`the package has runtime dependencies (${deps.join(", ")}): bundle them into the server`);
  for (const s of ["preinstall", "install", "postinstall", "prepare"]) {
    if (meta.scripts?.[s]) problems.push(`the package has a "${s}" script: the server must need no install step`);
  }
  if (!members.some((m) => m.name === `package/${bin}` && (m.type === "0" || m.type === "\0"))) {
    problems.push(`the package has no regular file package/${bin} (the manifest's "bin")`);
  }
  // Only plain files and folders, each named once: links, PAX or GNU headers (which could rename what an installer
  // writes) and repeated names are refused, so what is checked here is what the editor unpacks.
  const seen = new Set();
  for (const m of members) {
    // A name must already be canonical (no "", "." or ".." segments, no backslash, NFC); duplicates are compared the way
    // a case-insensitive disk sees them, so "dist/Server.js" and "dist//server.js" cannot shadow "dist/server.js".
    const bare = m.type === "5" ? m.name.replace(/\/$/, "") : m.name;
    const parts = bare.split("/");
    if (bare.includes("\\") || parts.some((x) => x === "" || x === ".") || bare !== bare.normalize("NFC")) {
      problems.push(`the package names a member in a non-canonical form: ${JSON.stringify(m.name)}`);
    }
    const key = bare.normalize("NFC").toLowerCase();
    if (!["0", "\0", "5"].includes(m.type)) {
      problems.push(
        m.type === "1" || m.type === "2"
          ? `the package holds a link: ${m.name}`
          : `the package holds an entry of tar type "${m.type}" (${m.name}): only plain files and folders`,
      );
    }
    if (m.name.split("/").includes("..") || m.name.startsWith("/")) problems.push(`a member escapes the folder: ${m.name}`);
    if (seen.has(key)) problems.push(`the package names ${m.name} twice (ignoring case)`);
    seen.add(key);
  }
  return problems;
}

async function defaultFetch(url) {
  const r = await fetch(url, { redirect: "follow" });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Characters that could rewrite what a terminal or a text view shows: C0/C1 controls (escape sequences, carriage
 * return, bell), and the marks that reorder text or break lines unseen. The app refuses a manifest holding one. */
const HIDES_TEXT = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

/** A name that could pass for another, as the app judges it (design "Security review" 13): it changes under NFKC
 * (full-width, mathematical, enclosed or letterlike forms), or it mixes Latin letters with letters of another script.
 * A name wholly in one other script is allowed. */
export function lookalike(s) {
  if (typeof s !== "string") return false;
  if (s.normalize("NFKC") !== s) return true;
  // IPA, phonetic and small-capital letters pass for ASCII ones (ᴏ, ɪ) though they are Latin script.
  if (/[\u0250-\u02af\u1d00-\u1dbf\u2c60-\u2c7f\ua720-\ua7ff\uab30-\uab6f]/u.test(s)) return true;
  return /\p{Script=Latin}/u.test(s) && /(?!\p{Script=Latin})\p{L}/u.test(s);
}

/** The first field of `v` (as a JSON path) holding a character in HIDES_TEXT, or null. */
export function hiddenTextField(v, at = "integration.json") {
  if (typeof v === "string") return HIDES_TEXT.test(v) ? at : null;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const f = hiddenTextField(v[i], `${at}[${i}]`);
      if (f) return f;
    }
    return null;
  }
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (HIDES_TEXT.test(k)) return `${at} (a key)`;
      const f = hiddenTextField(x, `${at}.${k}`);
      if (f) return f;
    }
  }
  return null;
}

/**
 * The checks of one integration. `opts.fetchBytes(url)` downloads (tests pass their own); `opts.offline` skips them.
 * Returns problems as "integrations/<id>: …" strings.
 */
export async function checkIntegration(i, opts = {}) {
  const root = opts.root ?? ROOT;
  const fetchBytes = opts.fetchBytes ?? defaultFetch;
  const p = [];
  const at = (msg) => p.push(`integrations/${i.id}: ${msg}`);
  if (!i.manifestBytes) {
    at("integration.json is missing");
    return p;
  }
  if (i.parseError) {
    at(`integration.json is not JSON: ${i.parseError}`);
    return p;
  }
  const m = i.manifest;
  const hidden = hiddenTextField(m);
  if (hidden) at(`${hidden} holds a control or text-direction character`);
  for (const [what, text] of [["name", m.name], ["publisher.name", m.publisher?.name]]) {
    if (lookalike(text)) at(`${what} mixes Latin letters with lookalike letters from another script`);
  }
  const v = schemaValidator(root);
  if (!v(m)) for (const e of v.errors) at(`integration.json${e.instancePath || ""} ${e.message}`);
  if (m.id !== i.id) at(`the id "${m.id}" must equal the folder name "${i.id}"`);
  if (typeof m.licence === "string" && !OSI_LICENCES.has(m.licence)) {
    at(`licence "${m.licence}" is not an OSI-approved SPDX identifier (for example MIT, Apache-2.0, BSD-3-Clause)`);
  }
  const tools = new Set(m.server?.tools ?? []);
  for (const t of m.server?.asksAlways ?? []) if (!tools.has(t)) at(`asksAlways names "${t}", which is not in tools`);

  // Skills: inside the folder, present, with frontmatter.
  for (const s of m.skills ?? []) {
    const file = resolve(i.dir, s);
    if (!file.startsWith(resolve(i.dir) + sep)) {
      at(`skill path "${s}" leaves the integration's folder`);
      continue;
    }
    if (!existsSync(file)) {
      at(`skill "${s}" does not exist`);
      continue;
    }
    const fm = skillFrontmatter(readFileSync(file, "utf8"));
    if (!fm?.name || !fm?.description) at(`skill "${s}" needs frontmatter with name and description`);
  }

  // Every file: no links, no credentials, no blocked names.
  const hashes = readBlockedHashes(root);
  for (const f of filesIn(i.dir)) {
    const rel = relative(i.dir, f.path);
    if (f.link) {
      at(`${rel} is a symbolic link`);
      continue;
    }
    if (statSync(f.path).size > 256 * 1024) {
      at(`${rel} is over 256 KB: integrations hold manifests and skills, not binaries`);
      continue;
    }
    const text = readFileSync(f.path, "utf8");
    text.split("\n").forEach((line, n) => {
      for (const [what, re] of SECRET_PATTERNS) if (re.test(line)) at(`${rel}:${n + 1} looks like a credential (${what})`);
    });
    if (blockedWords(text, hashes).length) at(`${rel} contains a name this registry may not use`);
  }

  if (opts.offline || !m.server) return p;
  // Network: the pinned files are what the manifest says.
  try {
    if (m.server.node) {
      const n = m.server.node;
      const tgz = await fetchBytes(n.tarball);
      const got = sha512Integrity(tgz);
      if (got !== n.integrity) at(`the package file's integrity is ${got}, the manifest says ${n.integrity}`);
      if (new URL(n.tarball).host === "registry.npmjs.org") {
        const meta = JSON.parse((await fetchBytes(`https://registry.npmjs.org/${n.package}/${n.version}`)).toString("utf8"));
        if (meta.dist?.integrity !== n.integrity) at(`npm says ${n.package}@${n.version} has integrity ${meta.dist?.integrity}`);
        if (meta.dist?.tarball !== n.tarball) at(`npm says ${n.package}@${n.version}'s package file is ${meta.dist?.tarball}`);
      }
      for (const prob of checkPackage(tgz, n.bin)) at(prob);
    }
    for (const [platform, d] of Object.entries(m.server.download ?? {})) {
      const got = sha256(await fetchBytes(d.url));
      if (got !== d.sha256) at(`the ${platform} download's SHA-256 is ${got}, the manifest says ${d.sha256}`);
    }
  } catch (e) {
    at(`could not download a pinned file: ${e.message}`);
  }
  return p;
}

/** A pull request changes one integration's folder, plus the regenerated index and catalogue. */
/** GitHub lists at most this many files of a pull request; a list that long may be cut, so it is refused. */
export const CHANGED_FILES_LIMIT = 3000;

export function checkChangedPaths(paths) {
  const ids = new Set();
  const other = [];
  if (paths.filter((x) => x.trim()).length >= CHANGED_FILES_LIMIT) {
    return { ids: [], problems: [`the pull request changes ${CHANGED_FILES_LIMIT} or more files: one integration at a time`] };
  }
  for (const path of paths.map((x) => x.trim()).filter(Boolean)) {
    const m = /^integrations\/([^/]+)\//.exec(path);
    if (m) ids.add(m[1]);
    else if (!GENERATED.has(path)) other.push(path);
  }
  const p = [];
  if (ids.size > 1) p.push(`this pull request changes ${ids.size} integrations (${[...ids].join(", ")}): one per pull request`);
  if (other.length) {
    p.push(`a submission may change only integrations/<id>/, index/v1.json and README.md; also changed: ${other.join(", ")}`);
  }
  return { ids: [...ids], problems: p };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
  const root = resolve(opt("--root") ?? ROOT);
  const offline = args.includes("--offline");
  const changedFile = opt("--changed");
  const problems = [];
  let only = null;
  if (changedFile) {
    const r = checkChangedPaths(readFileSync(changedFile, "utf8").split("\n"));
    problems.push(...r.problems);
    only = new Set(r.ids);
  }
  // The checker and its schema come from this file's repository (in CI, the base branch), the integrations from root.
  const all = readIntegrations(root);
  const ids = new Map();
  for (const i of all) {
    if (i.manifest?.id && ids.has(i.manifest.id)) problems.push(`the id "${i.manifest.id}" is used twice`);
    ids.set(i.manifest?.id, i.id);
  }
  for (const i of all) {
    if (only && !only.has(i.id)) continue;
    problems.push(...(await checkIntegration(i, { root: ROOT, offline })));
  }
  for (const x of problems) console.error(`✗ ${x}`);
  const n = only ? only.size : all.length;
  console.log(problems.length ? `${problems.length} problem(s)` : `✓ ${n} integration(s) pass every check`);
  process.exit(problems.length ? 1 : 0);
}

if (isMain(import.meta.url)) await main();
