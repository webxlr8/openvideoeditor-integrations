# OpenVideoEditor integrations

Integrations add other people's services to [OpenVideoEditor](https://github.com/webxlr8/openvideoeditor), an
agent-native desktop video editor for macOS and Windows: a stock or music library, a transcription service, a brand
kit, a place to publish. This repository is the public registry the app installs them from.

> **Status: not installable yet.** The app's Integrations section is being built (planned for 0.1.0-alpha.3). You can
> already build and submit an integration; it will be installable when that build is out.

## What an integration is

- **Skills**: text playbooks that AI agents read before an edit, for example how to score a cut or style captions.
- **A tool server** (optional): a small [MCP](https://modelcontextprotocol.io) server the editor's chat can call, for
  example "search tracks" or "download this clip". It runs as its own process, never inside the editor.

Before installing, the app shows what an integration may reach (network hosts, files), the secrets it needs (kept in
your system's keychain), and whether this registry's maintainers reviewed it. In a chat, an integration's tools run
only after you allow them there. Everything the app downloads is checked against the hashes in this registry.

## Catalogue

<!-- catalogue:start -->
| Integration | What it does | Kind | Publisher | Reviewed |
| --- | --- | --- | --- | --- |
| [Example: colour cards](integrations/example-color-card/integration.json) | The template integration: makes solid-colour cards (backgrounds, title backings) for the timeline. | skills + tools | OpenVideoEditor | yes |
| [Freesound](integrations/freesound/integration.json) | Search Freesound for sound effects and ambiences and bring their previews in, credited. | skills + tools | OpenVideoEditor | yes |
| [Starter skills](integrations/starter-skills/integration.json) | Three playbooks for agents: caption styling, colour matching and interview cutting. | skills | OpenVideoEditor | yes |
| [Wikimedia Commons](integrations/wikimedia-commons/integration.json) | Search Wikimedia Commons for openly licensed images, video and sound, and bring them in with attribution. | skills + tools | OpenVideoEditor | yes |
<!-- catalogue:end -->

## Build one

Start from [`template/`](template/) and read [the builder's guide](docs/building.md). Submit with a pull request:
[CONTRIBUTING.md](CONTRIBUTING.md) says what is checked and what review covers. To report an integration, see
[SECURITY.md](SECURITY.md).

## Licence

The registry's tools, schemas and documents are under the [MIT licence](LICENSE). Each folder under `integrations/<id>/`
is under the licence its `integration.json` names.
