# Building an integration

An integration is a folder, `integrations/<id>/`, with an `integration.json` and the files it names. This guide covers
the manifest, how a tool server gets its results into the editor, secrets, testing locally and submitting.

## The manifest

```json
{
  "id": "music-library",
  "name": "Music Library",
  "version": "1.2.0",
  "description": "Search and license tracks from Example Music.",
  "publisher": { "name": "Example Music", "url": "https://example.com" },
  "licence": "MIT",
  "homepage": "https://github.com/example/ove-music",
  "skills": ["skills/scoring-a-cut/SKILL.md"],
  "server": {
    "node": {
      "package": "@example/ove-music-mcp",
      "version": "1.2.0",
      "tarball": "https://github.com/example/ove-music/releases/download/v1.2.0/ove-music-mcp-1.2.0.tgz",
      "integrity": "sha512-…",
      "bin": "dist/server.js"
    },
    "tools": ["search_tracks", "download_track", "license_track"],
    "asksAlways": ["license_track"]
  },
  "permissions": { "network": ["api.example.com"], "files": "own" },
  "secrets": [{ "env": "EXAMPLE_MUSIC_KEY", "label": "API key", "url": "https://example.com/keys" }]
}
```

| Field | What it is |
| --- | --- |
| `id` | Lowercase letters, digits and hyphens; the folder's name; unique in the registry. |
| `name`, `publisher.name` | Shown as given. A name that mixes Latin letters with letters of another script (a Cyrillic `е` in `Example`), uses full-width, mathematical or small-capital letters, or contains the app's name (OpenVideoEditor) is refused; the app's name is kept for integrations its maintainers publish. |
| `version` | `major.minor.patch`. Raise it with every change. |
| `licence` | An OSI-approved licence by its SPDX identifier (`MIT`, `Apache-2.0`, …). The folder is published under it. |
| `skills` | Paths of `SKILL.md` files in the folder. Each starts with `name:` and `description:` frontmatter. |
| `server.node` | A Node.js MCP server: a package file (`.tgz`, as `npm pack` makes) at an exact version, on npm's registry or any HTTPS address such as a GitHub release, its SHA-512 `integrity`, and the file to run. |
| `server.download` | Or a native executable per platform (`macos-arm64`, `windows-x64`): an HTTPS `url`, `sha256`, `bin`, and on macOS optionally `macosTeamId` (your team, which the signature must then carry). The app installs a download only when every program file in it is signed: on macOS with a **Developer ID Application** certificate (Apple Development certificates and ad hoc signatures are refused; notarize it too), on Windows with a valid Authenticode signature. |
| `server.tools` | Every tool the server offers. The editor refuses calls to tools not listed. |
| `server.asksAlways` | Tools that upload, publish or spend: the person is asked on every call. |
| `permissions.network` | The hosts the server talks to. |
| `permissions.files` | `none`, `own` (only its output folder) or `any`. |
| `secrets` | Keys the server needs, by environment variable name. The person enters them in the app; never put a value in the repository. Names may not start with `NODE_`, `DYLD_`, `LD_` or `OVE_`, or be `PATH`. |

## Tool servers

A Node.js server must be **one bundled file with no runtime dependencies and no install scripts**: the app downloads
your package file, checks its SHA-512, unpacks it and runs `node <bin>`. It never runs `npm install`. Bundle with
esbuild as [`template/server`](../template/server) does.

### Getting results into the editor

Your server never sees the project. It gets its own folder in `OVE_INTEGRATION_OUT`: write downloaded or generated
files there and return their paths from your tools. The agent then imports them with the editor's own `add_media` tool,
which in the chat accepts files from integration output folders. The import is one revision the person can undo. Say
this in your skill, as the template's skill does:

> After `download_track` returns a path, import it with `add_media` and place it on the Audio track.

### Secrets and environment

The editor starts your server through `ove integrations serve <id>`. That command gives your process only the secrets
you declared, `OVE_INTEGRATION_OUT`, a minimal `PATH`, the home and temporary folders, and the locale. Do not rely on
other environment variables.

## Testing locally

1. Build your package file and compute its integrity:
   `node -e "const c=require('crypto');console.log('sha512-'+c.createHash('sha512').update(require('fs').readFileSync(process.argv[1])).digest('base64'))" your.tgz`
2. Put your folder under `integrations/<id>/` in a clone of this repository and run:
   ```sh
   npm ci
   npm run check -- --offline      # everything except downloads
   npm run check                    # with downloads
   npm run build-index              # writes index/v1.json and the README catalogue
   ```
3. Point the app at your clone (once the Integrations section ships): Settings → Integrations → Registry address
   `file:///path/to/clone/index/v1.json`, or serve the folder and use `http://localhost:<port>/index/v1.json`. Every
   other address must be HTTPS.

## Submitting

Open one pull request per integration that changes only `integrations/<id>/`, `index/v1.json` and `README.md` (run
`npm run build-index` and commit both). [CONTRIBUTING.md](../CONTRIBUTING.md) lists every check and what review
covers.

## Coming later

Python (`uvx`) servers first, then remote (HTTP) MCP servers with sign-in. They are not accepted yet.
