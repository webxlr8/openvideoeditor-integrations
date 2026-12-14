// node build.mjs <server>: bundles servers/<server>/src/server.ts into dist/server.js (with the bundled code's licence
// notices beside it), packs it with `npm pack`, and prints the package file's SHA-512 integrity for integration.json.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const name = process.argv[2];
if (!name) throw new Error("usage: node build.mjs <server>");
const dir = join(here, name);
rmSync(join(dir, "dist"), { recursive: true, force: true });
await build({
  entryPoints: [join(dir, "src", "server.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  outfile: join(dir, "dist", "server.js"),
  legalComments: "linked",
  minify: false,
  logLevel: "warning",
});
const out = execFileSync("npm", ["pack", "--json", "--pack-destination", join(here, "packs")], { cwd: dir, encoding: "utf8" });
const file = join(here, "packs", JSON.parse(out)[0].filename);
const integrity = "sha512-" + createHash("sha512").update(readFileSync(file)).digest("base64");
console.log(JSON.stringify({ file, integrity }, null, 2));
