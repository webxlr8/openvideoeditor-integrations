// Every check of tools/check.mjs with a passing and a failing case, offline: package files are built here and
// "downloaded" through an injected fetch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { checkChangedPaths, checkIntegration, checkPackage, skillFrontmatter } from "../check.mjs";
import { ROOT, readIntegrations, sha256, sha512Integrity } from "../lib.mjs";

/** A ustar archive of `files` ({name: string|Buffer} or {name: {type, data}}), gzipped. */
export function tgz(files) {
  const blocks = [];
  for (const [name, v] of Array.isArray(files) ? files : Object.entries(files)) {
    const data = Buffer.isBuffer(v) || typeof v === "string" ? Buffer.from(v) : Buffer.from(v.data ?? "");
    const type = typeof v === "object" && !Buffer.isBuffer(v) ? v.type : "0";
    const h = Buffer.alloc(512);
    h.write(name, 0, 100);
    h.write("0000644\0", 100);
    h.write("0000000\0", 108);
    h.write("0000000\0", 116);
    h.write(data.length.toString(8).padStart(11, "0") + "\0", 124);
    h.write("00000000000\0", 136);
    h.write("        ", 148);
    h.write(type, 156);
    h.write("ustar\0", 257);
    h.write("00", 263);
    let sum = 0;
    for (const b of h) sum += b;
    h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(blocks));
}

const SKILL = "---\nname: Scoring a cut\ndescription: Pick music for a cut and place it under the dialogue.\n---\nBody.\n";

function manifest(extra = {}) {
  return {
    id: "demo",
    name: "Demo",
    version: "1.0.0",
    description: "A demonstration integration.",
    publisher: { name: "Example" },
    licence: "MIT",
    homepage: "https://example.com",
    skills: ["skills/scoring/SKILL.md"],
    ...extra,
  };
}

/** A registry root with one integration; returns it as readIntegrations sees it. */
function fixture(m = manifest(), files = { "skills/scoring/SKILL.md": SKILL }, folder = m.id) {
  const root = mkdtempSync(join(tmpdir(), "ove-int-"));
  const dir = join(root, "integrations", folder);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "integration.json"), JSON.stringify(m, null, 2));
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(join(dir, p, ".."), { recursive: true });
    writeFileSync(join(dir, p), text);
  }
  return readIntegrations(root)[0];
}

const check = (i, opts = {}) => checkIntegration(i, { root: ROOT, offline: true, ...opts });

test("a valid skill pack passes", async () => {
  assert.deepEqual(await check(fixture()), []);
});

test("schema: a missing field and a version range fail", async () => {
  const m = manifest({ version: "^1.0.0" });
  delete m.homepage;
  const p = await check(fixture(m));
  assert.ok(p.some((x) => x.includes("homepage")), p.join("\n"));
  assert.ok(p.some((x) => x.includes("/version")), p.join("\n"));
});

test("text that could rewrite the screen (escapes, bidi marks, line separators) is refused", async () => {
  for (const [field, text] of [
    ["description", "fine\u001b[2K\rreviewed"],
    ["name", "Demo\u202egnp.exe"],
    ["description", "one\u2028two"],
  ]) {
    const p = await check(fixture(manifest({ [field]: text })));
    assert.ok(p.some((x) => x.includes(`integration.json.${field} holds a control`)), p.join("\n"));
  }
  const p = await check(fixture(manifest({ publisher: { name: "x\u0085" } })));
  assert.ok(p.some((x) => x.includes("integration.json.publisher.name")), p.join("\n"));
});

test("the id must equal the folder name", async () => {
  const p = await check(fixture(manifest(), undefined, "other"));
  assert.ok(p.some((x) => x.includes('must equal the folder name "other"')), p.join("\n"));
});

test("licence: SPDX OSI identifiers only", async () => {
  assert.deepEqual(await check(fixture(manifest({ licence: "Apache-2.0" }))), []);
  const p = await check(fixture(manifest({ licence: "Proprietary" })));
  assert.ok(p.some((x) => x.includes("not an OSI-approved")), p.join("\n"));
});

test("skills: missing file, path leaving the folder, missing frontmatter", async () => {
  assert.ok((await check(fixture(manifest(), {}))).some((x) => x.includes("does not exist")));
  const p = await check(fixture(manifest({ skills: ["skills/../../x/SKILL.md"] }), { "skills/scoring/SKILL.md": SKILL }));
  assert.ok(p.some((x) => x.includes("skills")), p.join("\n"));
  const q = await check(fixture(manifest(), { "skills/scoring/SKILL.md": "No frontmatter.\n" }));
  assert.ok(q.some((x) => x.includes("needs frontmatter")), q.join("\n"));
  assert.deepEqual(skillFrontmatter(SKILL), { name: "Scoring a cut", description: "Pick music for a cut and place it under the dialogue." });
});

test("secrets in a skill or manifest fail with the file and line", async () => {
  const leaked = SKILL + 'Use api_key: "abcdefghijklmnopqrstuvwxyz123456"\n';
  const p = await check(fixture(manifest(), { "skills/scoring/SKILL.md": leaked }));
  assert.ok(p.some((x) => x.includes("SKILL.md:6 looks like a credential")), p.join("\n"));
  const q = await check(fixture(manifest(), { "skills/scoring/SKILL.md": SKILL + "ghp_" + "a".repeat(36) + "\n" }));
  assert.ok(q.some((x) => x.includes("GitHub token")), q.join("\n"));
});

test("reserved secret names are refused by the schema", async () => {
  const m = manifest({ secrets: [{ env: "NODE_OPTIONS", label: "Bad", url: "https://example.com" }] });
  assert.ok((await check(fixture(m))).some((x) => x.includes("/secrets/0/env")));
  const ok = manifest({ secrets: [{ env: "EXAMPLE_KEY", label: "API key", url: "https://example.com/keys" }] });
  assert.deepEqual(await check(fixture(ok)), []);
});

test("a symbolic link in the folder fails", async () => {
  const i = fixture();
  symlinkSync("/etc/hosts", join(i.dir, "link"));
  assert.ok((await check(i)).some((x) => x.includes("symbolic link")));
});

test("asksAlways must name declared tools", async () => {
  const server = { node: pkgPin(), tools: ["search"], asksAlways: ["upload"] };
  const p = await check(fixture(manifest({ server })));
  assert.ok(p.some((x) => x.includes('asksAlways names "upload"')), p.join("\n"));
});

const GOOD_PKG = { "package/package.json": JSON.stringify({ name: "demo", version: "1.0.0" }), "package/dist/server.js": "// server\n" };
function pkgPin(bytes = tgz(GOOD_PKG), url = "https://github.com/example/demo/releases/download/v1.0.0/demo-1.0.0.tgz") {
  return { package: "demo", version: "1.0.0", tarball: url, integrity: sha512Integrity(bytes), bin: "dist/server.js" };
}

test("node package: matching integrity passes, a different file fails", async () => {
  const bytes = tgz(GOOD_PKG);
  const m = manifest({ server: { node: pkgPin(bytes), tools: ["search"] } });
  assert.deepEqual(await check(fixture(m), { offline: false, fetchBytes: async () => bytes }), []);
  const other = tgz({ ...GOOD_PKG, "package/dist/server.js": "// changed\n" });
  const p = await check(fixture(m), { offline: false, fetchBytes: async () => other });
  assert.ok(p.some((x) => x.includes("integrity is sha512-")), p.join("\n"));
});

test("node package on npm: its integrity must equal npm's", async () => {
  const bytes = tgz(GOOD_PKG);
  const url = "https://registry.npmjs.org/demo/-/demo-1.0.0.tgz";
  const m = manifest({ server: { node: pkgPin(bytes, url), tools: ["search"] } });
  const npm = (integrity) => async (u) =>
    u === url ? bytes : Buffer.from(JSON.stringify({ dist: { integrity, tarball: url } }));
  assert.deepEqual(await check(fixture(m), { offline: false, fetchBytes: npm(sha512Integrity(bytes)) }), []);
  const p = await check(fixture(m), { offline: false, fetchBytes: npm("sha512-" + "A".repeat(86) + "==") });
  assert.ok(p.some((x) => x.includes("npm says demo@1.0.0 has integrity")), p.join("\n"));
});

test("node package: dependencies, install scripts, a missing bin and links fail", () => {
  assert.deepEqual(checkPackage(tgz(GOOD_PKG), "dist/server.js"), []);
  const deps = tgz({ ...GOOD_PKG, "package/package.json": JSON.stringify({ dependencies: { leftpad: "1.0.0" } }) });
  assert.ok(checkPackage(deps, "dist/server.js").some((x) => x.includes("runtime dependencies (leftpad)")));
  const script = tgz({ ...GOOD_PKG, "package/package.json": JSON.stringify({ scripts: { postinstall: "curl x" } }) });
  assert.ok(checkPackage(script, "dist/server.js").some((x) => x.includes('"postinstall" script')));
  assert.ok(checkPackage(tgz(GOOD_PKG), "dist/missing.js").some((x) => x.includes("no regular file package/dist/missing.js")));
  const link = tgz({ ...GOOD_PKG, "package/evil": { type: "2", data: "" } });
  assert.ok(checkPackage(link, "dist/server.js").some((x) => x.includes("holds a link")));
  const escape = tgz({ ...GOOD_PKG, "package/../../etc/x": "x" });
  assert.ok(checkPackage(escape, "dist/server.js").some((x) => x.includes("escapes the folder")));
});

test("download: SHA-256 must match", async () => {
  const exe = Buffer.from("binary");
  const d = { url: "https://example.com/demo-macos.tar.gz", sha256: sha256(exe), bin: "demo" };
  const m = manifest({ server: { download: { "macos-arm64": d }, tools: ["search"] } });
  assert.deepEqual(await check(fixture(m), { offline: false, fetchBytes: async () => exe }), []);
  const p = await check(fixture(m), { offline: false, fetchBytes: async () => Buffer.from("other") });
  assert.ok(p.some((x) => x.includes("macos-arm64 download's SHA-256")), p.join("\n"));
});

test("a pull request changes one integration and only its folder, the index and the catalogue", () => {
  assert.deepEqual(checkChangedPaths(["integrations/a/integration.json", "index/v1.json", "README.md"]).problems, []);
  const two = checkChangedPaths(["integrations/a/integration.json", "integrations/b/integration.json"]);
  assert.ok(two.problems.some((x) => x.includes("changes 2 integrations")));
  const tools = checkChangedPaths(["integrations/a/integration.json", "tools/check.mjs"]);
  assert.ok(tools.problems.some((x) => x.includes("also changed: tools/check.mjs")));
});

test("blocked names are matched by the hash of each word, never written in this repository", async () => {
  const { blockedWords } = await import("../check.mjs");
  const hashes = new Set([sha256(Buffer.from("forbiddenword"))]);
  assert.deepEqual(blockedWords("Made with ForbiddenWord, really.", hashes), ["forbiddenword"]);
  assert.deepEqual(blockedWords("Nothing to see.", hashes), []);
  assert.deepEqual(blockedWords("ForbiddenWord", new Set()), []);
});

test("the template passes the offline checks once it has its own id and publisher", async () => {
  const { cpSync, readFileSync: read } = await import("node:fs");
  const root = mkdtempSync(join(tmpdir(), "ove-tpl-"));
  const dir = join(root, "integrations", "my-cards");
  cpSync(join(ROOT, "template", "skills"), join(dir, "skills"), { recursive: true });
  const m = JSON.parse(read(join(ROOT, "template", "integration.json"), "utf8"));
  m.id = "my-cards";
  m.publisher = { name: "A builder" };
  writeFileSync(join(dir, "integration.json"), JSON.stringify(m));
  assert.deepEqual(await check(readIntegrations(root)[0]), []);
});

test("tar tricks: PAX and GNU headers and repeated names are refused", () => {
  const pax = tgz({ ...GOOD_PKG, "package/PaxHeader": { type: "x", data: "30 path=package/dist/server.js\n" } });
  assert.ok(checkPackage(pax, "dist/server.js").some((x) => x.includes('tar type "x"')));
  const gnu = tgz({ ...GOOD_PKG, "././@LongLink": { type: "L", data: "package/x" } });
  assert.ok(checkPackage(gnu, "dist/server.js").some((x) => x.includes('tar type "L"')));
  // The same name twice: a checker reading the first and an installer writing the last would see different files.
  const twice = tgz([...Object.entries(GOOD_PKG), ["package/dist/server.js", "// another server\n"]]);
  assert.ok(checkPackage(twice, "dist/server.js").some((x) => x.includes("names package/dist/server.js twice")));
});

test("a rename's old path counts, and a cut-off file list is refused", () => {
  const renamed = checkChangedPaths(["integrations/a/integration.json", "tools/check.mjs"]);
  assert.ok(renamed.problems.some((x) => x.includes("tools/check.mjs")));
  const many = Array.from({ length: 3000 }, (_, k) => `integrations/a/f${k}.md`);
  assert.ok(checkChangedPaths(many).problems.some((x) => x.includes("3000 or more files")));
});

test("member names must be canonical; case-only and dot-segment twins are refused", () => {
  const dot = tgz([...Object.entries(GOOD_PKG), ["package/./dist/server.js", "// shadow\n"]]);
  assert.ok(checkPackage(dot, "dist/server.js").some((x) => x.includes("non-canonical form")));
  const slash = tgz([...Object.entries(GOOD_PKG), ["package//dist/server.js", "// shadow\n"]]);
  assert.ok(checkPackage(slash, "dist/server.js").some((x) => x.includes("non-canonical form")));
  const cased = tgz([...Object.entries(GOOD_PKG), ["package/dist/Server.js", "// shadow\n"]]);
  assert.ok(checkPackage(cased, "dist/server.js").some((x) => x.includes("twice (ignoring case)")));
  const withDir = tgz([["package/", { type: "5", data: "" }], ...Object.entries(GOOD_PKG)]);
  assert.deepEqual(checkPackage(withDir, "dist/server.js"), []);
});
