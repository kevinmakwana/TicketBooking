/**
 * Root postinstall: generate Prisma client when the backend workspace is present.
 * Skips when backend/ is missing (e.g. frontend-only Docker build) so npm ci does not fail.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.join(__dirname, "..");
if (!fs.existsSync(path.join(root, "backend", "package.json"))) {
  process.exit(0);
}
const r = spawnSync("npm", ["run", "db:generate", "-w", "backend"], {
  cwd: root,
  stdio: "inherit",
  shell: true,
});
process.exit(r.status === null ? 1 : r.status);
