import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

/** A file's size and SHA-256 as the overworld build recorded them. */
type Entry = { path: string; bytes: number; sha256: string };

const repositoryRoot = process.cwd();
const assetDirectory = join(repositoryRoot, "public/overworld");
const manifestPath = join(assetDirectory, "manifest.json");
const { files, regions } = JSON.parse(await readFile(manifestPath, "utf8")) as {
  files?: Entry[];
  regions?: Entry;
};
if (files === undefined || regions === undefined) {
  throw new Error(`${manifestPath}: expected an object with files and regions`);
}
const discrepancies: string[] = [];

/** Compare one file's bytes with its entry; `entry.path` is relative to `base`. */
async function checkEntry(base: string, entry: Entry): Promise<void> {
  const bytes = await readFile(join(base, entry.path)).catch(() => undefined);
  if (bytes === undefined) {
    discrepancies.push(`${entry.path}: missing`);
  } else if (bytes.length !== entry.bytes) {
    discrepancies.push(`${entry.path}: byte count ${bytes.length}, expected ${entry.bytes}`);
  } else if (createHash("sha256").update(bytes).digest("hex") !== entry.sha256) {
    discrepancies.push(`${entry.path}: SHA-256 mismatch`);
  }
}

// Only files found under the asset directory are read, so a listed path that
// escapes it, or names a non-file, is missing rather than checked elsewhere.
const onDisk = new Set<string>();
for (const entry of await readdir(assetDirectory, { recursive: true, withFileTypes: true })) {
  const path = relative(assetDirectory, join(entry.parentPath, entry.name)).split(sep).join("/");
  if (entry.isFile()) onDisk.add(path);
  else if (!entry.isDirectory()) discrepancies.push(`${path}: not a regular file`);
}
onDisk.delete("manifest.json");
const listed = new Set(files.map((entry) => entry.path));
if (listed.size !== files.length) discrepancies.push(`${manifestPath}: duplicate paths`);
for (const entry of files) {
  if (onDisk.has(entry.path)) await checkEntry(assetDirectory, entry);
  else discrepancies.push(`${entry.path}: missing`);
}
for (const path of onDisk) {
  if (!listed.has(path)) discrepancies.push(`${path}: not listed in manifest`);
}
await checkEntry(repositoryRoot, regions);

if (discrepancies.length > 0) {
  for (const discrepancy of discrepancies) console.error(discrepancy);
  process.exitCode = 1;
} else {
  console.info(`Verified ${files.length + 1} overworld assets.`);
}
