// Search Wikimedia Commons (openly licensed media, no key) and download a file into this integration's output folder.
// Hosts: commons.wikimedia.org (the API) and upload.wikimedia.org (the files), as integration.json declares.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { download, failure, outPath, result } from "../../shared/mcp";

const API = "https://commons.wikimedia.org/w/api.php";
const FILES_HOST = "upload.wikimedia.org";
// Wikimedia asks every client to name itself (https://meta.wikimedia.org/wiki/User-Agent_policy).
const HEADERS = {
  "User-Agent": "OpenVideoEditor-WikimediaCommons/1.0 (https://github.com/webxlr8/openvideoeditor-integrations)",
};
const MAX_BYTES = 500 * 1024 * 1024;
const FILETYPE = { image: "bitmap", video: "video", audio: "audio" } as const;

type Info = {
  url: string;
  size: number;
  mime: string;
  width?: number;
  height?: number;
  descriptionurl: string;
  extmetadata?: Record<string, { value: string }>;
};

/** Plain text from the HTML Commons puts in metadata fields. */
const text = (html?: string) => (html ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

function describe(title: string, i: Info) {
  const m = i.extmetadata ?? {};
  const licence = text(m.LicenseShortName?.value) || "see the file page";
  const author = text(m.Artist?.value) || "unknown";
  return {
    title,
    mime: i.mime,
    size: i.size,
    width: i.width,
    height: i.height,
    licence,
    author,
    page: i.descriptionurl,
    attribution: `${title.replace(/^File:/, "")} by ${author}, ${licence}, via Wikimedia Commons`,
  };
}

async function api(params: Record<string, string>) {
  const url = `${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`Wikimedia Commons answered HTTP ${res.status}`);
  return (await res.json()) as { query?: { pages?: { title: string; imageinfo?: Info[] }[] } };
}

const IIPROP = { prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiextmetadatafilter: "LicenseShortName|Artist" };

const server = new McpServer({ name: "wikimedia-commons", version: "1.0.0" });

server.registerTool(
  "search_media",
  {
    title: "Search Wikimedia Commons",
    description:
      "Searches Wikimedia Commons for openly licensed images, video or sound. Returns titles with licence, author and attribution text; download one with download_media.",
    inputSchema: {
      query: z.string().min(2).max(200),
      kind: z.enum(["image", "video", "audio"]).default("image"),
      limit: z.number().int().min(1).max(20).default(10),
    },
  },
  async ({ query, kind, limit }) => {
    try {
      const r = await api({
        action: "query",
        generator: "search",
        gsrnamespace: "6",
        gsrsearch: `${query} filetype:${FILETYPE[kind]}`,
        gsrlimit: String(limit),
        ...IIPROP,
      });
      const items = (r.query?.pages ?? []).filter((p) => p.imageinfo?.[0]).map((p) => describe(p.title, p.imageinfo![0]));
      return result({ results: items });
    } catch (e) {
      return failure(`search failed: ${(e as Error).message}`);
    }
  },
);

server.registerTool(
  "download_media",
  {
    title: "Download from Wikimedia Commons",
    description:
      "Downloads a Commons file (by the title search_media returned) into the integration's folder and returns its path and attribution. Import it with the editor's add_media tool and keep the attribution in the credits.",
    inputSchema: { title: z.string().regex(/^File:.+/).max(300) },
  },
  async ({ title }) => {
    try {
      const r = await api({ action: "query", titles: title, ...IIPROP });
      const page = r.query?.pages?.[0];
      const info = page?.imageinfo?.[0];
      if (!page || !info) return failure(`no Commons file is called "${title}"`);
      const url = new URL(info.url);
      if (url.protocol !== "https:" || url.host !== FILES_HOST) return failure(`unexpected file address ${info.url}`);
      const path = outPath(decodeURIComponent(url.pathname.split("/").pop() ?? "commons-file"));
      const bytes = await download(info.url, path, HEADERS, MAX_BYTES);
      return result({ path, bytes, ...describe(page.title, info) });
    } catch (e) {
      return failure(`download failed: ${(e as Error).message}`);
    }
  },
);

async function main() {
  await server.connect(new StdioServerTransport());
}
main().catch((e) => {
  process.stderr.write(`wikimedia-commons: ${(e as Error).message}\n`);
  process.exit(1);
});
