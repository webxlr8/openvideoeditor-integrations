# Template integration

A working integration to copy: one skill and one tool server (`make_color_card`, which writes a PNG into the
integration's output folder). It is listed in the registry as `example-color-card`.

1. Copy this folder to `integrations/<your-id>/` (keep `server/` in your own repository if you prefer).
2. Edit `integration.json`: id, name, description, publisher, homepage, licence, tools, permissions, secrets.
3. Write your tools in `server/src/server.ts`. Keep the contract at the top of that file.
4. `cd server && npm install && npm run pack` makes `your-package-1.0.0.tgz`. Publish it (npm, or a GitHub release
   of your repository) and put its address and SHA-512 integrity in `integration.json`
   ([the guide](../docs/building.md#testing-locally) shows the command).
5. Write the skill: what the tools are for, and that results are imported with the editor's `add_media`.
6. Run the checks and open a pull request ([CONTRIBUTING.md](../CONTRIBUTING.md)).
