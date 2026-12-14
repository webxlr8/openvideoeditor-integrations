# Contributing an integration

One pull request per integration. It may change only `integrations/<id>/`, plus `index/v1.json` and `README.md`,
which `npm run build-index` regenerates. Start from [`template/`](template/) and [the builder's guide](docs/building.md).

## What the checks do

CI runs `tools/check.mjs` from this repository's `main` branch, never from your pull request, on your integration's
folder. It fails when:

- `integration.json` does not match [`schema/integration.v1.json`](schema/integration.v1.json), or its `id` differs
  from the folder name or is taken;
- a version is not exact (`^1.2.0`, `latest` and ranges are refused);
- the licence is not an OSI-approved SPDX identifier;
- a skill is missing, outside the folder, or has no `name`/`description` frontmatter;
- a file looks like a credential, is a symbolic link, is over 256 KB, or contains a name this registry may not use;
- a Node.js package file's SHA-512 differs from `integrity` (and from npm's record when it is on npm's registry), it
  has runtime dependencies or install scripts, `bin` is missing, or it holds links or paths leaving its folder;
- a download's SHA-256 differs from the manifest;
- the pull request changes more than one integration, or anything outside the allowed paths;
- `index/v1.json` or the README catalogue differs from a fresh build.

## What review covers

A maintainer marks an integration **reviewed** by adding its manifest and skill hashes to `reviewed.json`. The mark
then holds only while those exact files are unchanged: any change to the manifest (server, permissions, tools) or to a
skill's text drops it until the integration is reviewed again. Review means a maintainer:

1. read every skill for instructions that work against the person (sending data away, spending, deleting, hiding
   what it does);
2. compared the declared hosts, file access and `asksAlways` tools with what the server's source does;
3. read the server's source at the pinned version (the package file itself, not only the repository), and for
   downloads checked the signature;
4. checked that the publisher is who they say they are (homepage, repository, package owner);
5. checked that secrets are declared, not embedded, and that the server does not log them.

Review is a judgement, not a guarantee. Unreviewed integrations are still listed, below reviewed ones, with a warning
in the app.

Target time to a first review: 7 days. Maintainers: see [CODEOWNERS](.github/CODEOWNERS).

## Versions and updates

Raise `version` with every change. The app offers the update with what changed in permissions, secrets and tools, and
installs it only when the person accepts.

## Removal

Maintainers can revoke an integration (see [SECURITY.md](SECURITY.md)). The app turns a revoked integration off and
tells the person why.
