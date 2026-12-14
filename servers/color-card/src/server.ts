// The template's tool server: one tool that writes a file into the editor's output folder for this integration and
// returns its path, which the agent then imports with the editor's own add_media tool.
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { failure, outPath, result } from "../../shared/mcp";

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

/** A solid-colour RGB PNG. */
export function png(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([r, g, b], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const server = new McpServer({ name: "example-color-card", version: "1.0.0" });
server.registerTool(
  "make_color_card",
  {
    title: "Make a colour card",
    description:
      "Writes a solid-colour PNG (for example a background or a title card) and returns its path. Import it with the editor's add_media tool.",
    inputSchema: {
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).describe("Colour as #rrggbb"),
      width: z.number().int().min(16).max(3840).default(1920),
      height: z.number().int().min(16).max(2160).default(1080),
    },
  },
  async ({ color, width, height }) => {
    try {
      const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number];
      const path = outPath(`color-card-${color.slice(1).toLowerCase()}-${width}x${height}.png`);
      writeFileSync(path, png(width, height, rgb));
      return result({ path, width, height, color });
    } catch (e) {
      return failure(`could not make the card: ${(e as Error).message}`);
    }
  },
);

async function main() {
  await server.connect(new StdioServerTransport());
}
main().catch((e) => {
  process.stderr.write(`example-color-card: ${(e as Error).message}\n`);
  process.exit(1);
});
