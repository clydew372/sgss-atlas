import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isArchivesHttpsUrl } from "./bulbagarden-url";

/** Archives imageinfo for one sprite, as the API returns it and the manifest records it. */
type ArchivesImage = { url: string; timestamp: string; size: number; sha1: string };
type Untrusted<T> = Partial<Record<keyof T, unknown>>;
type SpriteRecord = ReturnType<typeof spriteRecord>;
/** `retrievedAt` is when the download run that wrote every sprite finished. */
type SpriteManifest = { retrievedAt: string; sprites: SpriteRecord[] };

const spriteDirectory = join(process.cwd(), "public/pokemon-sprites/bulbagarden");
const manifestPath = join(spriteDirectory, "manifest.json");
const speciesCount = 493;
const batchSize = 50;
const userAgent = "SGSS Atlas sprite asset verifier (local development project)";
// PNG signature, then an IHDR chunk declaring 32×32.
const png32Header = Buffer.from([
  ...[137, 80, 78, 71, 13, 10, 26, 10],
  ...[0, 0, 0, 13, ...Buffer.from("IHDR"), 0, 0, 0, 32, 0, 0, 0, 32],
]);
// An empty IEND chunk with its fixed CRC.
const pngEnd = Buffer.from([0, 0, 0, 0, ...Buffer.from("IEND"), 0xae, 0x42, 0x60, 0x82]);

function filenameOf(speciesId: number): string {
  return `${String(speciesId).padStart(3, "0")}MS3.png`;
}

/**
 * The manifest entry; its key order is the manifest's byte layout. The file is
 * `filenameOf(speciesId)`, a base-form 32×32 PNG, so only Archives facts are kept.
 */
function spriteRecord(speciesId: number, image: ArchivesImage) {
  return {
    speciesId,
    sourceUrl: image.url,
    sourceTimestamp: image.timestamp,
    size: image.size,
    sha1: image.sha1,
  };
}

function isArchivesUrl(value: unknown): boolean {
  const url = typeof value === "string" ? URL.parse(value) : null;
  return url !== null && isArchivesHttpsUrl(url);
}

function requireArchivesImage(
  image: Untrusted<ArchivesImage> | undefined,
  context: string,
): ArchivesImage {
  if (
    image === undefined ||
    !isArchivesUrl(image.url) ||
    typeof image.timestamp !== "string" ||
    typeof image.size !== "number" ||
    !Number.isSafeInteger(image.size) ||
    image.size < png32Header.length + pngEnd.length ||
    typeof image.sha1 !== "string" ||
    !/^[a-f0-9]{40}$/.test(image.sha1)
  ) {
    throw new Error(`${context}: image metadata is invalid`);
  }
  return image as ArchivesImage;
}

/** Throws `failure` unless the bytes are a whole 32×32 PNG with the expected size and SHA-1. */
function requirePng(bytes: Buffer, expected: ArchivesImage, failure: string): void {
  if (
    bytes.length !== expected.size ||
    createHash("sha1").update(bytes).digest("hex") !== expected.sha1 ||
    !bytes.subarray(0, png32Header.length).equals(png32Header) ||
    !bytes.subarray(-pngEnd.length).equals(pngEnd)
  ) {
    throw new Error(failure);
  }
}

/** The manifest must be exactly what a download would write, and every file must match it. */
async function checkLocal(): Promise<number> {
  const manifest = JSON.parse(
    await readFile(manifestPath, "utf8"),
  ) as Untrusted<SpriteManifest> | null;
  const sprites = manifest?.sprites;
  if (
    typeof manifest?.retrievedAt !== "string" ||
    Object.keys(manifest).length !== 2 ||
    !Array.isArray(sprites) ||
    sprites.length !== speciesCount
  ) {
    throw new Error(`${manifestPath}: expected retrievedAt and ${speciesCount} sprites`);
  }
  for (const [index, entry] of (sprites as Untrusted<SpriteRecord>[]).entries()) {
    const speciesId = index + 1;
    const filename = filenameOf(speciesId);
    const image = requireArchivesImage(
      {
        url: entry.sourceUrl,
        timestamp: entry.sourceTimestamp,
        size: entry.size,
        sha1: entry.sha1,
      },
      filename,
    );
    if (JSON.stringify(spriteRecord(speciesId, image)) !== JSON.stringify(entry)) {
      throw new Error(`${filename}: manifest entry is invalid`);
    }
    const bytes = await readFile(join(spriteDirectory, filename));
    requirePng(bytes, image, `${filename}: local bytes do not match the manifest`);
  }
  return sprites.length;
}

async function archivesRequest<T>(
  url: URL | string,
  context: string,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  try {
    const response = await fetch(url, { headers: { "User-Agent": userAgent } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await read(response);
  } catch (error) {
    throw new Error(`${context}: Archives request failed`, { cause: error });
  }
}

/** Archives metadata for each title, in order. */
async function resolveBatch(titles: string[]): Promise<ArchivesImage[]> {
  const endpoint = new URL("https://archives.bulbagarden.net/w/api.php");
  endpoint.search = new URLSearchParams({
    action: "query",
    titles: titles.join("|"),
    prop: "imageinfo",
    iiprop: "url|size|sha1|timestamp",
    format: "json",
  }).toString();
  type Page = { title?: unknown; imageinfo?: Untrusted<ArchivesImage>[] } | null;
  type Body = { query?: { pages?: Record<string, Page> } };
  const body = await archivesRequest(
    endpoint,
    `metadata from ${titles[0] ?? ""}`,
    (response) => response.json() as Promise<Body>,
  );
  const pages = Object.values(body.query?.pages ?? {});
  const images = new Map(pages.map((page) => [page?.title, page?.imageinfo?.[0]]));
  return titles.map((title) => requireArchivesImage(images.get(title), title));
}

async function download(): Promise<number> {
  await mkdir(spriteDirectory, { recursive: true });
  const records: SpriteRecord[] = [];
  for (let firstSpeciesId = 1; firstSpeciesId <= speciesCount; firstSpeciesId += batchSize) {
    const batchCount = Math.min(batchSize, speciesCount + 1 - firstSpeciesId);
    const titles = Array.from(
      { length: batchCount },
      (_, index) => `File:${filenameOf(firstSpeciesId + index)}`,
    );
    for (const [index, image] of (await resolveBatch(titles)).entries()) {
      const speciesId = firstSpeciesId + index;
      const filename = filenameOf(speciesId);
      const bytes = Buffer.from(
        await archivesRequest(image.url, filename, (response) => response.arrayBuffer()),
      );
      requirePng(bytes, image, `${filename}: download does not match Archives metadata`);
      await writeFile(join(spriteDirectory, filename), bytes);
      records.push(spriteRecord(speciesId, image));
      console.info(`Verified ${filename} (${bytes.length} bytes)`);
    }
  }
  const manifest: SpriteManifest = { retrievedAt: new Date().toISOString(), sprites: records };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return records.length;
}

const mode = process.argv.slice(2).join(" ");
if (mode !== "" && mode !== "--check") {
  throw new Error("Usage: bun run scripts/download-bulbapedia-sprites.ts [--check]");
}
const spriteCount = mode === "--check" ? await checkLocal() : await download();
console.info(
  `${mode === "--check" ? "Verified" : "Downloaded and verified"} ${spriteCount} canonical Bulbagarden PNGs.`,
);
