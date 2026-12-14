# Security

## Reporting an integration

If an integration does something it does not declare (reaches other hosts, reads other files, sends data away,
spends money without asking), contains instructions that work against the person, or impersonates someone:

- report it privately through **Security → Report a vulnerability** on this repository, or
- open an issue with the "Report an integration" form when the problem is not sensitive.

Please include the integration's id and version, what you saw, and how to reproduce it. Do not include your own API
keys or private files.

## What happens next

1. A maintainer confirms the report, normally within 3 days.
2. When an integration is harmful, a maintainer adds it to `revoked.json` with a reason and rebuilds the index. The app
   turns a revoked integration off the next time it reads the registry (when the person opens Settings → Integrations,
   or before a chat starts the integration's tools) and shows the reason.
3. The publisher is told and can submit a fixed version, which is reviewed again before it is marked reviewed.

## The registry itself

Vulnerabilities in this repository's tools, schemas or workflows: report them privately as above. Vulnerabilities in
the app: report them on [webxlr8/openvideoeditor](https://github.com/webxlr8/openvideoeditor).

## What the app checks and what it cannot

The app checks every file it downloads against this registry's hashes, keeps secrets in the system keychain and gives
each only to the integration that declared it, and runs a tool only after the person allows it in that chat. It cannot
sandbox a tool server: servers run with the person's rights, like any program they install. Review and revocation are
the safeguards for that.
