// Search Freesound (https://freesound.org) and download a sound's high-quality preview into this integration's
// output folder. Needs the person's Freesound API key in FREESOUND_API_KEY (the editor passes it from the keychain).
// Hosts: freesound.org (the API) and cdn.freesound.org (the previews), as integration.json declares.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { download, failure, outPath, result } from "../../shared/mcp";

const API = "https://freesound.org/apiv2";
const PREVIEW_HOST = "cdn.freesound.org";
const MAX_BYTES = 50 * 1024 * 1024;
const LICENCES = {
  cc0: 'license:"Creative Commons 0"',
  "cc-by": '(license:"Creative Commons 0" OR license:"Attribution")',
  any: "",
} as const;

type Sound = {
  id: number;
  name: string;
  username: string;
  license: string;
  duration: number;
  previews?: Record<string, string>;
};

/** The key as a header, never in an address (addresses end up in logs). */
function headers(): Record<string, string> {
  const key = process.env.FREESOUND_API_KEY;
  if (!key) throw new Error("no Freesound API key: add it in the editor, Settings → Integrations → Freesound");
  return { Authorization: `Token ${key}`, "User-Agent": "OpenVideoEditor-Freesound/1.0" };
}

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { headers: headers() });
  if (res.status === 401) throw new Error("Freesound refused the API key: check it in Settings → Integrations");
  if (!res.ok) throw new Error(`Freesound answered HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** What the agent needs to place a sound and credit it. */
function describe(s: Sound) {
  const licence = s.license.includes("publicdomain/zero")
    ? "CC0"
    : s.license.includes("/by-nc/")
      ? "CC BY-NC (no commercial use)"
      : s.license.includes("/by/")
        ? "CC BY"
        : s.license;
  return {
    id: s.id,
    name: s.name,
    author: s.username,
    seconds: Math.round(s.duration * 10) / 10,
    licence,
    page: `https://freesound.org/s/${s.id}/`,
    attribution: `"${s.name}" by ${s.username} (freesound.org/s/${s.id}), ${licence}`,
  };
}

const FIELDS = "id,name,username,license,duration,previews";
const server = new McpServer({ name: "freesound", version: "1.0.0" });

server.registerTool(
  "search_sounds",
  {
    title: "Search Freesound",
    description:
      "Searches Freesound for sound effects and ambiences. Returns ids with length, licence and attribution; download one with download_sound.",
    inputSchema: {
      query: z.string().min(2).max(200),
      max_seconds: z.number().positive().max(600).optional(),
      licence: z.enum(["cc0", "cc-by", "any"]).default("cc-by"),
      limit: z.number().int().min(1).max(20).default(10),
    },
  },
  async ({ query, max_seconds, licence, limit }) => {
    try {
      const filter = [LICENCES[licence], max_seconds ? `duration:[0 TO ${max_seconds}]` : ""].filter(Boolean).join(" ");
      const r = await get<{ results: Sound[] }>("/search/text/", {
        query,
        fields: FIELDS,
        page_size: String(limit),
        ...(filter ? { filter } : {}),
      });
      return result({ results: r.results.map(describe) });
    } catch (e) {
      return failure(`search failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "download_sound",
  {
    title: "Download a Freesound preview",
    description:
      "Downloads a sound's high-quality preview (MP3) into the integration's folder and returns its path and attribution. Import it with the editor's add_media tool; keep the attribution in the credits, and do not use CC BY-NC sounds in commercial work.",
    inputSchema: { id: z.number().int().positive() },
  },
  async ({ id }) => {
    try {
      const s = await get<Sound>(`/sounds/${id}/`, { fields: FIELDS });
      const url = s.previews?.["preview-hq-mp3"];
      if (!url) return failure(`sound ${id} has no high-quality preview`);
      const u = new URL(url);
      if (u.protocol !== "https:" || u.host !== PREVIEW_HOST) return failure(`unexpected preview address ${url}`);
      const path = outPath(`freesound-${id}-${s.name.replace(/\.[a-z0-9]+$/i, "")}.mp3`);
      const bytes = await download(url, path, headers(), MAX_BYTES);
      return result({ path, bytes, ...describe(s) });
    } catch (e) {
      return failure(`download failed: ${(e as Error).message}`);
    }
  },
);

async function main() {
  await server.connect(new StdioServerTransport());
}
main().catch((e) => {
  process.stderr.write(`freesound: ${(e as Error).message}\n`);
  process.exit(1);
});
