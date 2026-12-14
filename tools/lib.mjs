// Shared by tools/check.mjs and tools/build-index.mjs: reading integrations, hashing, the index.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** Whether a module is the program being run (its path may hold spaces). */
export const isMain = (url) => !!process.argv[1] && fileURLToPath(url) === process.argv[1];

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const sha512Integrity = (bytes) => "sha512-" + createHash("sha512").update(bytes).digest("base64");

/** Every integration folder under `integrations/`: { id, dir, manifestPath, manifestBytes, manifest }. */
export function readIntegrations(root = ROOT) {
  const base = join(root, "integrations");
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const dir = join(base, d.name);
      const manifestPath = join(dir, "integration.json");
      const manifestBytes = existsSync(manifestPath) ? readFileSync(manifestPath) : null;
      let manifest = null;
      let parseError = null;
      if (manifestBytes) {
        try {
          manifest = JSON.parse(manifestBytes.toString("utf8"));
        } catch (e) {
          parseError = e.message;
        }
      }
      return { id: d.name, dir, manifestPath: relative(root, manifestPath), manifestBytes, manifest, parseError };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function readJson(path, fallback) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;
}

/** The index as tools/build-index.mjs makes it: deterministic, so CI can compare it with the committed one. */
export function buildIndex(root = ROOT) {
  const reviewed = readJson(join(root, "reviewed.json"), {});
  const revoked = readJson(join(root, "revoked.json"), {});
  const integrations = readIntegrations(root)
    .filter((i) => i.manifest)
    .map((i) => {
      const manifestSha256 = sha256(i.manifestBytes);
      const skills = (i.manifest.skills ?? []).map((p) => {
        const file = join(i.dir, p);
        return { path: relative(root, file), sha256: existsSync(file) ? sha256(readFileSync(file)) : "" };
      });
      const r = reviewed[i.id];
      // Reviewed only while the manifest and every skill are exactly what a maintainer reviewed.
      const isReviewed =
        !!r &&
        r.manifestSha256 === manifestSha256 &&
        skills.length === Object.keys(r.skills ?? {}).length &&
        skills.every((s) => r.skills?.[s.path] === s.sha256);
      return { manifest: i.manifest, manifestPath: i.manifestPath, manifestSha256, skills, reviewed: isReviewed };
    });
  return {
    format: 1,
    integrations,
    revoked: Object.entries(revoked)
      .map(([id, reason]) => ({ id, reason }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}

export const indexText = (index) => JSON.stringify(index, null, 2) + "\n";

// test
