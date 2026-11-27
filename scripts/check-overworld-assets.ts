import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, sep } from "node:path";

const assetDirectory = "public/overworld";
const regionsPath = "src/overworld/regions.json";
// Repository paths use "/" on every platform, so they compare equal to the
// normalized walk below and match the build's sha256sum lines.
const manifestPath = `${assetDirectory}/manifest.json`;
const { files } = JSON.parse(await readFile(manifestPath, "utf8")) as {
  files?: { count: number; sha256: string };
};
if (files === undefined) throw new Error(`${manifestPath}: expected a files digest`);

const sha256 = (contents: Buffer | string): string =>
  createHash("sha256").update(contents).digest("hex");

// The build hashes the sha256sum lines of every published file, sorted by repository path.
const published = [regionsPath];
for (const entry of await readdir(assetDirectory, { recursive: true, withFileTypes: true })) {
  const path = join(entry.parentPath, entry.name).split(sep).join("/");
  if (entry.isFile() && path !== manifestPath) published.push(path);
  else if (!entry.isFile() && !entry.isDirectory()) throw new Error(`${path}: not a regular file`);
}
published.sort();
let listing = "";
for (const path of published) listing += `${sha256(await readFile(path))}  ${path}\n`;

if (published.length !== files.count || sha256(listing) !== files.sha256) {
  console.error(
    `${String(published.length)} published files do not match the manifest digest of ${String(files.count)}`,
  );
  process.exitCode = 1;
} else {
  console.info(`Verified ${String(published.length)} overworld assets.`);
}
