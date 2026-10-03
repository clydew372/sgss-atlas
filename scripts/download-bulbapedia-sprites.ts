import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

type ImageRecord = {
  speciesId: number;
  form: number;
  filename: string;
  sourceFileTitle: string;
  sourceUrl: string;
  descriptionUrl: string;
  sourceTimestamp: string;
  retrievedAt: string;
  mime: string;
  width: number;
  height: number;
  size: number;
  sha1: string;
};

type ApiImageMetadata = {
  url: string;
  descriptionurl: string;
  timestamp: string;
  mime: string;
  size: number;
  sha1: string;
};

const repositoryRoot = process.cwd();
const spriteDirectory = join(repositoryRoot, "public/pokemon-sprites/bulbagarden");
const manifestPath = join(spriteDirectory, "manifest.json");
const archivesApi = "https://archives.bulbagarden.net/w/api.php";
const expectedAgent = "SGSS Atlas sprite asset verifier (local development project)";
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function expectedFilename(speciesId: number): string {
  return `${String(speciesId).padStart(3, "0")}MS3.png`;
}

function parsePng(pngBytes: Buffer, context: string): { width: number; height: number } {
  if (pngBytes.length < 33 || !pngBytes.subarray(0, 8).equals(pngSignature)) {
    throw new Error(`${context}: response is not a complete PNG`);
  }
  let chunkOffset = 8;
  let firstChunkIsHeader = false;
  let foundEnd = false;
  let width = 0;
  let height = 0;
  while (chunkOffset + 12 <= pngBytes.length) {
    const chunkLength = pngBytes.readUInt32BE(chunkOffset);
    const chunkEnd = chunkOffset + 12 + chunkLength;
    if (chunkEnd > pngBytes.length) throw new Error(`${context}: truncated PNG chunk`);
    const chunkType = pngBytes.toString("ascii", chunkOffset + 4, chunkOffset + 8);
    if (!firstChunkIsHeader) {
      if (chunkType !== "IHDR" || chunkLength !== 13) throw new Error(`${context}: invalid IHDR`);
      width = pngBytes.readUInt32BE(chunkOffset + 8);
      height = pngBytes.readUInt32BE(chunkOffset + 12);
      firstChunkIsHeader = true;
    }
    if (chunkType === "IEND") {
      if (chunkLength !== 0 || chunkEnd !== pngBytes.length)
        throw new Error(`${context}: invalid PNG IEND`);
      foundEnd = true;
      break;
    }
    chunkOffset = chunkEnd;
  }
  if (!firstChunkIsHeader || !foundEnd || width !== 32 || height !== 32) {
    throw new Error(`${context}: expected complete 32×32 PNG`);
  }
  return { width, height };
}

function sha1Of(pngBytes: Buffer): string {
  return createHash("sha1").update(pngBytes).digest("hex");
}

function requireImageRecord(record: ImageRecord, expectedId: number): void {
  const filename = expectedFilename(expectedId);
  const expectedTitle = `File:${filename}`;
  const originalUrl = new URL(record.sourceUrl);
  if (
    record.speciesId !== expectedId ||
    record.form !== 0 ||
    record.filename !== filename ||
    record.sourceFileTitle !== expectedTitle ||
    originalUrl.protocol !== "https:" ||
    originalUrl.hostname !== "archives.bulbagarden.net" ||
    record.mime !== "image/png" ||
    record.width !== 32 ||
    record.height !== 32 ||
    !Number.isSafeInteger(record.size) ||
    record.size < 33 ||
    !/^[a-f0-9]{40}$/.test(record.sha1)
  ) {
    throw new Error(`${filename}: manifest metadata is invalid`);
  }
}

async function verifyLocalAssets(): Promise<ImageRecord[]> {
  const manifestText = await readFile(manifestPath, "utf8");
  const manifestValue: unknown = JSON.parse(manifestText);
  if (!Array.isArray(manifestValue) || manifestValue.length !== 493) {
    throw new Error(`${manifestPath}: expected 493 manifest entries`);
  }
  const records = manifestValue as ImageRecord[];
  for (let speciesId = 1; speciesId <= 493; speciesId += 1) {
    const record = records[speciesId - 1];
    if (record === undefined) throw new Error(`Missing manifest entry for species ${speciesId}`);
    requireImageRecord(record, speciesId);
    const pngBytes = await readFile(join(spriteDirectory, record.filename));
    const dimensions = parsePng(pngBytes, record.filename);
    const actualSha1 = sha1Of(pngBytes);
    if (
      pngBytes.length !== record.size ||
      actualSha1 !== record.sha1 ||
      dimensions.width !== record.width ||
      dimensions.height !== record.height
    ) {
      throw new Error(`${record.filename}: local bytes do not match manifest`);
    }
  }
  return records;
}

async function resolveBatch(speciesIds: number[]): Promise<Map<number, ApiImageMetadata>> {
  const titles = speciesIds.map((speciesId) => `File:${expectedFilename(speciesId)}`);
  const endpoint = new URL(archivesApi);
  endpoint.search = new URLSearchParams({
    action: "query",
    titles: titles.join("|"),
    prop: "imageinfo",
    iiprop: "url|size|mime|sha1|timestamp",
    format: "json",
  }).toString();
  let response: Response;
  try {
    response = await fetch(endpoint, { headers: { "User-Agent": expectedAgent } });
  } catch (error) {
    throw new Error(`Archives metadata request failed for ${titles[0]}`, { cause: error });
  }
  if (!response.ok)
    throw new Error(`Archives metadata request failed (${response.status}) for ${titles[0]}`);
  let responseValue: unknown;
  try {
    responseValue = await response.json();
  } catch (error) {
    throw new Error(`Archives metadata response is not JSON for ${titles[0]}`, { cause: error });
  }
  if (typeof responseValue !== "object" || responseValue === null || !("query" in responseValue)) {
    throw new Error(`Archives metadata response is malformed for ${titles[0]}`);
  }
  const responseQuery = responseValue.query;
  if (typeof responseQuery !== "object" || responseQuery === null || !("pages" in responseQuery)) {
    throw new Error(`Archives metadata response is malformed for ${titles[0]}`);
  }
  const pages = responseQuery.pages;
  if (typeof pages !== "object" || pages === null)
    throw new Error(`Archives metadata response is malformed for ${titles[0]}`);
  const resolved = new Map<number, ApiImageMetadata>();
  for (const pageValue of Object.values(pages)) {
    if (typeof pageValue !== "object" || pageValue === null) {
      throw new Error(`Archives returned a malformed image record for ${titles[0]}`);
    }
    const pageRecord = pageValue as Record<string, unknown>;
    const pageTitle = pageRecord["title"];
    if (typeof pageTitle !== "string") {
      throw new Error(`Archives returned a malformed image record for ${titles[0]}`);
    }
    const imageValues = pageRecord["imageinfo"];
    const image = Array.isArray(imageValues)
      ? (imageValues[0] as ApiImageMetadata | undefined)
      : undefined;
    const match = /^File:(\d{3})MS3\.png$/.exec(pageTitle);
    if (match === null || image === undefined)
      throw new Error(`Archives has no canonical source for ${pageTitle}`);
    const speciesId = Number(match[1]);
    if (!speciesIds.includes(speciesId))
      throw new Error(`Archives returned unexpected title ${pageTitle}`);
    if (
      typeof image.url !== "string" ||
      typeof image.descriptionurl !== "string" ||
      typeof image.timestamp !== "string" ||
      image.mime !== "image/png" ||
      !Number.isSafeInteger(image.size) ||
      image.size < 33 ||
      !/^[a-f0-9]{40}$/.test(image.sha1)
    ) {
      throw new Error(`${pageTitle}: Archives image metadata is invalid`);
    }
    let originalUrl: URL;
    let descriptionUrl: URL;
    try {
      originalUrl = new URL(image.url);
      descriptionUrl = new URL(image.descriptionurl);
    } catch (error) {
      throw new Error(`${pageTitle}: Archives URLs are malformed`, { cause: error });
    }
    if (originalUrl.protocol !== "https:" || originalUrl.hostname !== "archives.bulbagarden.net") {
      throw new Error(`${pageTitle}: original URL is outside Archives Bulbagarden`);
    }
    if (
      descriptionUrl.protocol !== "https:" ||
      descriptionUrl.hostname !== "archives.bulbagarden.net"
    ) {
      throw new Error(`${pageTitle}: description URL is outside Archives Bulbagarden`);
    }
    resolved.set(speciesId, image);
  }
  for (const speciesId of speciesIds) {
    if (!resolved.has(speciesId))
      throw new Error(`Archives omitted ${expectedFilename(speciesId)}`);
  }
  return resolved;
}

async function downloadAssets(): Promise<ImageRecord[]> {
  await mkdir(spriteDirectory, { recursive: true });
  const records: ImageRecord[] = [];
  for (let firstId = 1; firstId <= 493; firstId += 50) {
    const speciesIds = Array.from(
      { length: Math.min(50, 494 - firstId) },
      (_, index) => firstId + index,
    );
    const sourceRecords = await resolveBatch(speciesIds);
    for (const speciesId of speciesIds) {
      const filename = expectedFilename(speciesId);
      const image = sourceRecords.get(speciesId);
      if (image === undefined) throw new Error(`Missing resolved source for ${filename}`);
      let response: Response;
      try {
        response = await fetch(image.url, { headers: { "User-Agent": expectedAgent } });
      } catch (error) {
        throw new Error(`${filename}: original download failed`, { cause: error });
      }
      if (!response.ok)
        throw new Error(`${filename}: original download failed (${response.status})`);
      let originalBytes: ArrayBuffer;
      try {
        originalBytes = await response.arrayBuffer();
      } catch (error) {
        throw new Error(`${filename}: original response body failed`, { cause: error });
      }
      const pngBytes = Buffer.from(originalBytes);
      const dimensions = parsePng(pngBytes, filename);
      const actualSha1 = sha1Of(pngBytes);
      if (
        pngBytes.length !== image.size ||
        actualSha1 !== image.sha1 ||
        dimensions.width !== 32 ||
        dimensions.height !== 32
      ) {
        throw new Error(`${filename}: downloaded original does not match Archives metadata`);
      }
      await writeFile(join(spriteDirectory, filename), pngBytes);
      records.push({
        speciesId,
        form: 0,
        filename,
        sourceFileTitle: `File:${filename}`,
        sourceUrl: image.url,
        descriptionUrl: image.descriptionurl,
        sourceTimestamp: image.timestamp,
        retrievedAt: new Date().toISOString(),
        mime: "image/png",
        width: 32,
        height: 32,
        size: image.size,
        sha1: image.sha1,
      });
      console.info(`Verified ${filename} (${pngBytes.length} bytes)`);
    }
  }
  if (records.length !== 493) throw new Error(`Expected 493 originals; received ${records.length}`);
  await writeFile(manifestPath, `${JSON.stringify(records, null, 2)}\n`);
  return records;
}

const cliArguments = process.argv.slice(2);
if (cliArguments.length > 1 || (cliArguments.length === 1 && cliArguments[0] !== "--check")) {
  throw new Error("Usage: bun run scripts/download-bulbapedia-sprites.ts [--check]");
}
const checkedRecords =
  cliArguments[0] === "--check" ? await verifyLocalAssets() : await downloadAssets();
console.info(
  `${cliArguments[0] === "--check" ? "Verified" : "Downloaded and verified"} ${checkedRecords.length} canonical Bulbagarden PNGs.`,
);
