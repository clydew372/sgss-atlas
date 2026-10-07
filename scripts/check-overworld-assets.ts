import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";

type ManifestEntry = {
  path: string;
  bytes: number;
  sha256: string;
};

const repositoryRoot = process.cwd();
const assetDirectory = join(repositoryRoot, "public/overworld");
const manifestPath = join(assetDirectory, "manifest.json");

/** Validate one manifest entry whose path must stay inside `base`. */
function parseEntry(entry: unknown, label: string, base: string): ManifestEntry {
  if (
    typeof entry !== "object" ||
    entry === null ||
    !("path" in entry) ||
    !("bytes" in entry) ||
    !("sha256" in entry) ||
    typeof entry.path !== "string" ||
    !Number.isSafeInteger(entry.bytes) ||
    typeof entry.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(entry.sha256)
  ) {
    throw new Error(`${manifestPath}: invalid ${label}`);
  }
  const path = entry.path;
  if (
    path.length === 0 ||
    path.includes("\\") ||
    path.startsWith("/") ||
    path.split("/").some((part) => part === "" || part === "." || part === "..") ||
    resolve(base, path) !== resolve(base, path.replaceAll("/", sep))
  ) {
    throw new Error(`${manifestPath}: unsafe path in ${label}`);
  }
  return { path, bytes: entry.bytes as number, sha256: entry.sha256 };
}

function parseManifest(value: unknown): { files: ManifestEntry[]; regions: ManifestEntry } {
  if (
    typeof value !== "object" ||
    value === null ||
    !("files" in value) ||
    !Array.isArray(value.files) ||
    !("regions" in value)
  ) {
    throw new Error(`${manifestPath}: expected an object with files and regions`);
  }
  const seen = new Set<string>();
  const files = value.files.map((entry: unknown, index: number) => {
    const parsed = parseEntry(entry, `files[${String(index)}]`, assetDirectory);
    if (seen.has(parsed.path)) throw new Error(`${manifestPath}: duplicate path ${parsed.path}`);
    seen.add(parsed.path);
    return parsed;
  });
  return { files, regions: parseEntry(value.regions, "regions", repositoryRoot) };
}

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(path)));
    else if (entry.isFile()) files.push(relative(assetDirectory, path).split(sep).join("/"));
    else throw new Error(`${path}: expected a regular file or directory`);
  }
  return files;
}

/** Compare one file's bytes with its manifest entry, recording any mismatch. */
async function checkEntry(base: string, entry: ManifestEntry, out: string[]): Promise<void> {
  const bytes = await readFile(join(base, entry.path));
  if (bytes.length !== entry.bytes) {
    out.push(`${entry.path}: byte count ${bytes.length}, expected ${entry.bytes}`);
  }
  if (createHash("sha256").update(bytes).digest("hex") !== entry.sha256) {
    out.push(`${entry.path}: SHA-256 mismatch`);
  }
}

async function verify(): Promise<void> {
  const manifest = parseManifest(JSON.parse(await readFile(manifestPath, "utf8")) as unknown);
  const expected = new Set(manifest.files.map((entry) => entry.path));
  const actual = new Set(
    (await listFiles(assetDirectory)).filter((path) => path !== "manifest.json"),
  );
  const discrepancies: string[] = [];

  for (const entry of manifest.files) {
    if (actual.has(entry.path)) await checkEntry(assetDirectory, entry, discrepancies);
    else discrepancies.push(`${entry.path}: missing`);
  }
  for (const path of actual) {
    if (!expected.has(path)) discrepancies.push(`${path}: not listed in manifest`);
  }
  try {
    await checkEntry(repositoryRoot, manifest.regions, discrepancies);
  } catch {
    discrepancies.push(`${manifest.regions.path}: missing`);
  }

  if (discrepancies.length > 0) {
    for (const discrepancy of discrepancies) console.error(discrepancy);
    process.exitCode = 1;
    return;
  }
  console.info(`Verified ${manifest.files.length + 1} overworld assets.`);
}

await verify();
