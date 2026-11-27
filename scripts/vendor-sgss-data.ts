/**
 * Refresh the vendored copy of the sgss-data dataset crate from a local
 * sgss-data checkout.
 *
 * Usage: bun run scripts/vendor-sgss-data.ts <sgss-data-checkout> [revision]
 *
 * Files are read from the committed revision (default HEAD), never from the
 * working tree, so the copy is reproducible from the revision recorded in
 * vendor/sgss-data/README.md. Only what Atlas compiles against is copied: the
 * dataset crate's manifest and sources, the workspace manifest it inherits
 * from, and the fixtures that Atlas's own tests read.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const VENDOR_ROOT = "vendor/sgss-data";
const CRATE_PATHS = ["crates/dataset/Cargo.toml", "crates/dataset/src"];
const FIXTURE_PATHS = [
  "fixtures/dataset-v3/valid.json",
  "fixtures/dataset-v3/invalid-schema-version.case.json",
  "fixtures/dataset-v3/invalid-provenance-gap.case.json",
];
// The upstream workspace also builds ROM extraction crates that Atlas does not vendor.
const WORKSPACE_MEMBERS = /^members = \[[^\]]*\]$/m;

const [checkout, revision = "HEAD"] = process.argv.slice(2);
if (checkout === undefined) {
  console.error("usage: bun run scripts/vendor-sgss-data.ts <sgss-data-checkout> [revision]");
  process.exit(2);
}

function git(...args: string[]): Buffer {
  const result = spawnSync("git", ["-C", checkout ?? ".", ...args], { maxBuffer: 1 << 26 });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr.toString().trim()}`);
  }
  return result.stdout;
}

const commit = git("rev-parse", "--verify", `${revision}^{commit}`).toString().trim();
const cratePaths = git("ls-tree", "-r", "--name-only", commit, "--", ...CRATE_PATHS)
  .toString()
  .split("\n")
  .filter((path) => path.length > 0);

const workspaceManifest = git("show", `${commit}:Cargo.toml`).toString();
if (!WORKSPACE_MEMBERS.test(workspaceManifest)) {
  throw new Error("upstream Cargo.toml no longer has a one-line members list; update this script");
}

rmSync(VENDOR_ROOT, { recursive: true, force: true });
function writeVendored(path: string, contents: Buffer | string): void {
  const target = join(VENDOR_ROOT, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, contents);
}

writeVendored(
  "Cargo.toml",
  workspaceManifest.replace(WORKSPACE_MEMBERS, 'members = ["crates/dataset"]'),
);
for (const path of [...cratePaths, ...FIXTURE_PATHS]) {
  writeVendored(path, git("show", `${commit}:${path}`));
}
writeVendored(
  "README.md",
  `# Vendored sgss-data

This directory is a generated copy of the \`sgss-data\` dataset crate at
commit \`${commit}\`. Atlas uses it to parse and attest the dataset documents
it imports. Don't edit these files by hand. Change \`sgss-data\` upstream, then
refresh the copy:

\`\`\`sh
bun run scripts/vendor-sgss-data.ts <path-to-sgss-data> [revision]
\`\`\`
`,
);

console.info(`Vendored sgss-data ${commit} (${String(cratePaths.length)} crate files).`);
