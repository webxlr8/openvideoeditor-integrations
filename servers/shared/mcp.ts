// Shared by this registry's tool servers: the output folder contract and small helpers.
import { mkdirSync } from "node:fs";
import { basename, join } from "node:path";

/** The folder the editor gives this integration for its results (OVE_INTEGRATION_OUT); created when missing. */
export function outFolder(): string {
  const out = process.env.OVE_INTEGRATION_OUT;
  if (!out) throw new Error("OVE_INTEGRATION_OUT is not set: start this server through the editor");
  mkdirSync(out, { recursive: true });
  return out;
}

/** A file name safe on macOS and Windows, inside the output folder. */
export function outPath(name: string): string {
  const safe = basename(name)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/, "")
    .slice(0, 120) || "file";
  return join(outFolder(), safe);
}

/** A tool result: JSON for the agent, as one text block. */
export const result = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

/** A tool error the agent can read and pass on. */
export const failure = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

/** Downloads `url` to `path`, refusing files over `maxBytes`. Returns the byte count. */
export async function download(url: string, path: string, headers: Record<string, string>, maxBytes: number) {
  const { createWriteStream } = await import("node:fs");
  const res = await fetch(url, { headers, redirect: "follow" });
  if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`);
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new Error(`the file is ${declared} bytes, over the ${maxBytes}-byte limit`);
  const file = createWriteStream(path);
  let total = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.length;
    if (total > maxBytes) {
      file.destroy();
      throw new Error(`the file is over the ${maxBytes}-byte limit`);
    }
    if (!file.write(chunk)) await new Promise((r) => file.once("drain", r));
  }
  await new Promise<void>((resolve, reject) => file.end((e?: Error | null) => (e ? reject(e) : resolve())));
  return total;
}
