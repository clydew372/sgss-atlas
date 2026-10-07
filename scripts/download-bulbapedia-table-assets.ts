import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isArchivesHttpsUrl } from "./bulbagarden-url";

type IconDefinition = {
  key: string;
  sourceFileTitle: string;
  displayWidth: number;
  displayHeight: number;
  thumbnailWidth?: number;
};

type ImageMetadata = {
  sourceFileTitle: string;
  sourceUrl: string;
  descriptionUrl: string;
  sourceTimestamp: string;
  mime: string;
  width: number;
  height: number;
  size: number;
  sourceSha1: string;
};

type PublishedImage = ImageMetadata & {
  filename: string;
  retrievedAt: string;
  sha256: string;
};

type NationalDexEntry = { id: number; types: string[] };

const repositoryRoot = process.cwd();
const imageDirectory = join(repositoryRoot, "public/encounter-icons/bulbagarden");
const sourceDirectory = join(repositoryRoot, "src");
const manifestPath = join(imageDirectory, "manifest.json");
const presentationPath = join(sourceDirectory, "bulbapediaPresentation.json");
const archivesApi = "https://archives.bulbagarden.net/w/api.php";
const bulbapediaApi = "https://bulbapedia.bulbagarden.net/w/api.php";
const requestAgent = "SGSS Atlas Bulbapedia table asset downloader (local development project)";
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const iconDefinitions: readonly IconDefinition[] = [
  {
    key: "morning",
    sourceFileTitle: "File:Morning Icon BDSP.png",
    displayWidth: 30,
    displayHeight: 30,
    thumbnailWidth: 30,
  },
  {
    key: "day",
    sourceFileTitle: "File:Day Icon BDSP.png",
    displayWidth: 30,
    displayHeight: 30,
    thumbnailWidth: 30,
  },
  {
    key: "night",
    sourceFileTitle: "File:Night Icon BDSP.png",
    displayWidth: 30,
    displayHeight: 30,
    thumbnailWidth: 30,
  },
  {
    key: "headbutt_johto",
    sourceFileTitle: "File:HGSS Headbutt Johto.png",
    displayWidth: 20,
    displayHeight: 22,
    thumbnailWidth: 20,
  },
  {
    key: "headbutt_kanto",
    sourceFileTitle: "File:HGSS Headbutt Kanto.png",
    displayWidth: 20,
    displayHeight: 22,
    thumbnailWidth: 20,
  },
  { key: "grass", sourceFileTitle: "File:HGSS Grass.png", displayWidth: 24, displayHeight: 21 },
  { key: "cave", sourceFileTitle: "File:HGSS Cave.png", displayWidth: 46, displayHeight: 46 },
  { key: "building", sourceFileTitle: "File:HGSS Door.png", displayWidth: 20, displayHeight: 15 },
  {
    key: "stairs",
    sourceFileTitle: "File:HGSS Stairs.png",
    displayWidth: 20,
    displayHeight: 28,
    thumbnailWidth: 20,
  },
  { key: "surf", sourceFileTitle: "File:HGSS Surf M.png", displayWidth: 30, displayHeight: 38 },
  {
    key: "rock_smash",
    sourceFileTitle: "File:Gen IV Rock Smash.png",
    displayWidth: 16,
    displayHeight: 16,
  },
  {
    key: "old_rod",
    sourceFileTitle: "File:Bag Old Rod III Sprite.png",
    displayWidth: 24,
    displayHeight: 24,
  },
  {
    key: "good_rod",
    sourceFileTitle: "File:Bag Good Rod III Sprite.png",
    displayWidth: 24,
    displayHeight: 24,
  },
  {
    key: "super_rod",
    sourceFileTitle: "File:Bag Super Rod III Sprite.png",
    displayWidth: 24,
    displayHeight: 24,
  },
  {
    key: "swarm",
    sourceFileTitle: "File:Pokégear HGSS m.png",
    displayWidth: 25,
    displayHeight: 24,
    thumbnailWidth: 25,
  },
  {
    key: "meridian_sound",
    sourceFileTitle: "File:PokeNav.png",
    displayWidth: 17,
    displayHeight: 24,
    thumbnailWidth: 17,
  },
  {
    key: "pastoral_sound",
    sourceFileTitle: "File:Poketch_blue.png",
    displayWidth: 25,
    displayHeight: 24,
    thumbnailWidth: 25,
  },
];
const iconAliases: Readonly<Record<string, string>> = {
  surf_swarm: "surf",
  night_fishing: "super_rod",
};
const canonicalTypes = [
  "Bug",
  "Dark",
  "Dragon",
  "Electric",
  "Fairy",
  "Fighting",
  "Fire",
  "Flying",
  "Ghost",
  "Grass",
  "Ground",
  "Ice",
  "Normal",
  "Poison",
  "Psychic",
  "Rock",
  "Steel",
  "Stellar",
  "Water",
  "???",
] as const;
const nationalDexSourceUrl =
  "https://bulbapedia.bulbagarden.net/wiki/List_of_Pok%C3%A9mon_by_National_Pok%C3%A9dex_number";
const typeColorSourceUrl = "https://bulbapedia.bulbagarden.net/wiki/Help:Color_templates";
const generationTypeChangesSourceUrl =
  "https://bulbapedia.bulbagarden.net/wiki/Draft:List_of_modified_Pok%C3%A9mon%27s_type";
const generationIvTypeOverrides: Readonly<Record<number, readonly string[]>> = {
  35: ["Normal"],
  36: ["Normal"],
  39: ["Normal"],
  40: ["Normal"],
  122: ["Psychic"],
  173: ["Normal"],
  174: ["Normal"],
  175: ["Normal"],
  176: ["Normal", "Flying"],
  183: ["Water"],
  184: ["Water"],
  209: ["Normal"],
  210: ["Normal"],
  280: ["Psychic"],
  281: ["Psychic"],
  282: ["Psychic"],
  298: ["Normal"],
  303: ["Steel"],
  439: ["Psychic"],
  468: ["Normal", "Flying"],
};
function buildPaletteSources() {
  return {
    nationalDex: nationalDexSourceUrl,
    typeColors: typeColorSourceUrl,
    generationIvTypeOverrides: {
      sourceUrl: generationTypeChangesSourceUrl,
      entries: Object.entries(generationIvTypeOverrides).map(([speciesId, types]) => ({
        speciesId: Number(speciesId),
        types,
      })),
    },
  };
}

function requirePng(
  bytes: Buffer,
  context: string,
  expectedWidth: number,
  expectedHeight: number,
): void {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(pngSignature)) {
    throw new Error(`${context}: response is not a PNG file`);
  }
  if (bytes.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error(`${context}: PNG lacks an IHDR header`);
  }
  const actualWidth = bytes.readUInt32BE(16);
  const actualHeight = bytes.readUInt32BE(20);
  if (actualWidth !== expectedWidth || actualHeight !== expectedHeight) {
    throw new Error(
      `${context}: expected ${expectedWidth}×${expectedHeight}px, received ${actualWidth}×${actualHeight}px`,
    );
  }
}

async function requestJson(url: URL, sourceLabel: string): Promise<unknown> {
  const response = await fetch(url, { headers: { "User-Agent": requestAgent } });
  if (!response.ok) throw new Error(`${sourceLabel}: HTTP ${response.status}`);
  return response.json();
}

function matchesWikiTitle(actualTitle: string | undefined, expectedTitle: string): boolean {
  return actualTitle?.replaceAll("_", " ") === expectedTitle.replaceAll("_", " ");
}

function parseImageMetadata(payload: unknown, expectedTitle: string): ImageMetadata {
  const query = payload as {
    query?: {
      pages?: Record<string, { title?: string; imageinfo?: Array<Record<string, unknown>> }>;
    };
  };
  const page = Object.values(query.query?.pages ?? {}).find((candidate) =>
    matchesWikiTitle(candidate.title, expectedTitle),
  );
  const image = page?.imageinfo?.[0];
  if (!page || !image)
    throw new Error(`${expectedTitle}: Archives returned no canonical image metadata`);
  const originalUrl = image["url"];
  const imageMime = image["mime"];
  const originalWidth = image["width"];
  const originalHeight = image["height"];
  const originalSize = image["size"];
  const originalSha1 = image["sha1"];
  const timestamp = image["timestamp"];
  const description = image["descriptionurl"];
  if (
    typeof originalUrl !== "string" ||
    typeof imageMime !== "string" ||
    typeof originalWidth !== "number" ||
    typeof originalHeight !== "number" ||
    typeof originalSize !== "number" ||
    typeof originalSha1 !== "string" ||
    typeof timestamp !== "string" ||
    typeof description !== "string"
  ) {
    throw new Error(`${expectedTitle}: Archives returned incomplete image metadata`);
  }
  const parsedUrl = new URL(originalUrl);
  if (!isArchivesHttpsUrl(parsedUrl)) {
    throw new Error(`${expectedTitle}: image URL is not on the Archives HTTPS host`);
  }
  const sourceSha1 = originalSha1.toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(sourceSha1))
    throw new Error(`${expectedTitle}: Archives returned an invalid SHA-1`);
  return {
    sourceFileTitle: page.title ?? expectedTitle,
    sourceUrl: originalUrl,
    descriptionUrl: description,
    sourceTimestamp: timestamp,
    mime: imageMime,
    width: originalWidth,
    height: originalHeight,
    size: originalSize,
    sourceSha1,
  };
}

async function resolveImage(
  definition: IconDefinition,
): Promise<{ metadata: ImageMetadata; bytes: Buffer }> {
  const queryUrl = new URL(archivesApi);
  const parameters: Record<string, string> = {
    action: "query",
    prop: "imageinfo",
    titles: definition.sourceFileTitle,
    iiprop: "url|size|mime|sha1|timestamp",
    format: "json",
  };
  if (definition.thumbnailWidth !== undefined)
    parameters["iiurlwidth"] = String(definition.thumbnailWidth);
  for (const [key, value] of Object.entries(parameters)) queryUrl.searchParams.set(key, value);
  const payload = (await requestJson(queryUrl, definition.sourceFileTitle)) as {
    query?: {
      pages?: Record<string, { title?: string; imageinfo?: Array<Record<string, unknown>> }>;
    };
  };
  const page = Object.values(payload.query?.pages ?? {}).find((candidate) =>
    matchesWikiTitle(candidate.title, definition.sourceFileTitle),
  );
  const image = page?.imageinfo?.[0];
  const metadata = parseImageMetadata(payload, definition.sourceFileTitle);
  const thumbnailUrl = image?.["thumburl"];
  const imageUrl = definition.thumbnailWidth === undefined ? metadata.sourceUrl : thumbnailUrl;
  if (typeof imageUrl !== "string")
    throw new Error(
      `${definition.sourceFileTitle}: Archives did not return the requested thumbnail`,
    );
  const parsedImageUrl = new URL(imageUrl);
  if (!isArchivesHttpsUrl(parsedImageUrl)) {
    throw new Error(
      `${definition.sourceFileTitle}: requested image URL is not on the Archives HTTPS host`,
    );
  }
  const imageResponse = await fetch(imageUrl, { headers: { "User-Agent": requestAgent } });
  if (!imageResponse.ok)
    throw new Error(
      `${definition.sourceFileTitle}: image request failed with HTTP ${imageResponse.status}`,
    );
  const bytes = Buffer.from(await imageResponse.arrayBuffer());
  if (definition.thumbnailWidth === undefined && bytes.length !== metadata.size) {
    throw new Error(`${definition.sourceFileTitle}: original byte length disagrees with imageinfo`);
  }
  if (
    definition.thumbnailWidth === undefined &&
    createHash("sha1").update(bytes).digest("hex") !== metadata.sourceSha1
  ) {
    throw new Error(`${definition.sourceFileTitle}: original SHA-1 disagrees with imageinfo`);
  }
  requirePng(bytes, definition.sourceFileTitle, definition.displayWidth, definition.displayHeight);
  return {
    metadata: {
      ...metadata,
      sourceUrl: imageUrl,
      width: definition.displayWidth,
      height: definition.displayHeight,
      size: bytes.length,
    },
    bytes,
  };
}

async function fetchNationalDexTypes(): Promise<NationalDexEntry[]> {
  const dexUrl = new URL(bulbapediaApi);
  for (const [key, value] of Object.entries({
    action: "parse",
    page: "List of Pokémon by National Pokédex number",
    prop: "text",
    format: "json",
  })) {
    dexUrl.searchParams.set(key, value);
  }
  const response = await fetch(dexUrl, { headers: { "User-Agent": requestAgent } });
  if (!response.ok)
    throw new Error(`Bulbapedia National Pokédex request failed with HTTP ${response.status}`);
  const payload = (await response.json()) as { parse?: { text?: { "*"?: string } } };
  const html = payload.parse?.text?.["*"];
  if (typeof html !== "string")
    throw new Error("Bulbapedia National Pokédex response did not contain rendered HTML");
  const entries = new Map<number, NationalDexEntry>();
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowHtml = row[1];
    if (rowHtml === undefined) throw new Error("National Pokédex row capture is missing");
    const idMatch = rowHtml.match(/#(\d{4})/);
    if (!idMatch) continue;
    const id = Number(idMatch[1]);
    if (id < 1 || id > 493 || entries.has(id)) continue;
    const typeColors = [
      ...rowHtml.matchAll(
        /style="background:\s*#([\da-f]{6})"[^>]*>[\s\S]*?href="\/wiki\/([^"/]+)_\(type\)"/gi,
      ),
    ];
    const types = typeColors.map((match) => {
      const typeName = match[2];
      if (typeName === undefined)
        throw new Error(`National Pokédex row ${id} has a missing type capture`);
      return decodeURIComponent(typeName.replaceAll("_", " "));
    });
    if (types.length < 1 || types.length > 2)
      throw new Error(
        `National Pokédex row ${String(id).padStart(4, "0")} has no canonical type pair`,
      );
    entries.set(id, { id, types });
  }
  const missing = Array.from({ length: 493 }, (_, index) => index + 1).filter(
    (id) => !entries.has(id),
  );
  if (missing.length > 0)
    throw new Error(`National Pokédex omitted species ${missing.slice(0, 12).join(", ")}`);
  return [...entries.values()].sort((left, right) => left.id - right.id);
}

async function expandTypeColor(typeName: string, variant: "light" | "dark"): Promise<string> {
  const url = new URL(bulbapediaApi);
  const sourceText = `{{${typeName} color ${variant}}}`;
  for (const [key, value] of Object.entries({
    action: "expandtemplates",
    text: sourceText,
    prop: "wikitext",
    format: "json",
  })) {
    url.searchParams.set(key, value);
  }
  const payload = (await requestJson(url, `{{${typeName} color ${variant}}}`)) as {
    expandtemplates?: { wikitext?: string };
  };
  const expansion = payload.expandtemplates?.wikitext;
  const color = expansion?.match(/#?([\da-f]{6})/i)?.[1];
  if (!color)
    throw new Error(`Bulbapedia did not expand {{${typeName} color ${variant}}} to a hex color`);
  return `#${color.toUpperCase()}`;
}

async function createPresentation(
  speciesEntries: readonly NationalDexEntry[],
  icons: readonly PublishedImage[],
): Promise<void> {
  const palettes = new Map<string, { light: string; dark: string }>();
  for (const typeName of canonicalTypes) {
    palettes.set(typeName, {
      light: await expandTypeColor(typeName, "light"),
      dark: await expandTypeColor(typeName, "dark"),
    });
  }
  const species: Record<string, { background: string; border: string }> = {};
  for (const entry of speciesEntries) {
    const paletteTypes = generationIvTypeOverrides[entry.id] ?? entry.types;
    const primaryType = paletteTypes[0];
    if (primaryType === undefined)
      throw new Error(`Species ${entry.id} has no primary palette type`);
    const secondaryType = paletteTypes[1] ?? primaryType;
    const primaryPalette = palettes.get(primaryType);
    const secondaryPalette = palettes.get(secondaryType);
    if (!primaryPalette || !secondaryPalette)
      throw new Error(
        `No Bulbapedia color templates for species ${entry.id}: ${paletteTypes.join("/")}`,
      );
    species[String(entry.id)] = { background: primaryPalette.light, border: secondaryPalette.dark };
  }
  const iconsByKey: Record<string, { filename: string; width: number; height: number }> = {};
  for (const definition of iconDefinitions) {
    const image = icons.find((candidate) =>
      matchesWikiTitle(candidate.sourceFileTitle, definition.sourceFileTitle),
    );
    if (!image) throw new Error(`No downloaded asset for ${definition.key}`);
    iconsByKey[definition.key] = {
      filename: image.filename,
      width: definition.displayWidth,
      height: definition.displayHeight,
    };
  }
  for (const [alias, source] of Object.entries(iconAliases)) {
    const icon = iconsByKey[source];
    if (icon === undefined) throw new Error(`No downloaded asset for alias ${alias}: ${source}`);
    iconsByKey[alias] = { ...icon };
  }
  await writeFile(presentationPath, `${JSON.stringify({ species, icons: iconsByKey }, null, 2)}\n`);
}

async function downloadAssets(): Promise<PublishedImage[]> {
  await mkdir(imageDirectory, { recursive: true });
  const publishedImages: PublishedImage[] = [];
  for (const definition of iconDefinitions) {
    const { metadata, bytes } = await resolveImage(definition);
    const filename = `${definition.key}.png`;
    await writeFile(join(imageDirectory, filename), bytes);
    publishedImages.push({
      ...metadata,
      filename,
      retrievedAt: new Date().toISOString(),
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  const speciesEntries = await fetchNationalDexTypes();
  const paletteSources = buildPaletteSources();
  await writeFile(
    manifestPath,
    `${JSON.stringify({ sourcePage: "https://bulbapedia.bulbagarden.net/wiki/Johto_Route_31", paletteSources, icons: publishedImages }, null, 2)}\n`,
  );
  await createPresentation(speciesEntries, publishedImages);
  return publishedImages;
}
async function refreshPalettes(): Promise<PublishedImage[]> {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    sourcePage?: string;
    icons?: PublishedImage[];
  };
  if (!Array.isArray(manifest.icons))
    throw new Error("Ancillary image manifest must exist before refreshing palettes");
  const speciesEntries = await fetchNationalDexTypes();
  const paletteSources = buildPaletteSources();
  await createPresentation(speciesEntries, manifest.icons);
  await writeFile(
    manifestPath,
    `${JSON.stringify({ sourcePage: manifest.sourcePage, paletteSources, icons: manifest.icons }, null, 2)}\n`,
  );
  return manifest.icons;
}

async function verifyLocalAssets(): Promise<PublishedImage[]> {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    icons?: PublishedImage[];
    paletteSources?: {
      nationalDex?: string;
      typeColors?: string;
      generationIvTypeOverrides?: {
        sourceUrl?: string;
        entries?: Array<{ speciesId: number; types: string[] }>;
      };
    };
  };
  if (!Array.isArray(manifest.icons) || manifest.icons.length !== iconDefinitions.length) {
    throw new Error(
      `Expected ${iconDefinitions.length} documented original Bulbapedia icons in ${manifestPath}`,
    );
  }
  const paletteSources = manifest.paletteSources;
  if (
    paletteSources?.nationalDex !== nationalDexSourceUrl ||
    paletteSources.typeColors !== typeColorSourceUrl ||
    paletteSources.generationIvTypeOverrides?.sourceUrl !== generationTypeChangesSourceUrl
  ) {
    throw new Error("Palette source metadata does not document the Bulbapedia type sources");
  }
  const recordedOverrides = paletteSources.generationIvTypeOverrides.entries ?? [];
  for (const [speciesIdText, types] of Object.entries(generationIvTypeOverrides)) {
    const recorded = recordedOverrides.find((entry) => entry.speciesId === Number(speciesIdText));
    if (!recorded || recorded.types.join("/") !== types.join("/")) {
      throw new Error(
        `Manifest omits the Generation IV type override for species ${speciesIdText}`,
      );
    }
  }
  for (const definition of iconDefinitions) {
    const record = manifest.icons.find((candidate) =>
      matchesWikiTitle(candidate.sourceFileTitle, definition.sourceFileTitle),
    );
    if (!record) throw new Error(`${definition.sourceFileTitle}: manifest entry is missing`);
    let sourceUrl: URL;
    try {
      sourceUrl = new URL(record.sourceUrl);
    } catch {
      throw new Error(`${record.filename}: source URL is not the Archives host`);
    }
    if (!isArchivesHttpsUrl(sourceUrl))
      throw new Error(`${record.filename}: source URL is not the Archives host`);
    if (!/^[a-f0-9]{64}$/.test(record.sha256))
      throw new Error(`${record.filename}: invalid SHA-256 metadata`);
    const bytes = await readFile(join(imageDirectory, record.filename));
    if (createHash("sha256").update(bytes).digest("hex") !== record.sha256)
      throw new Error(`${record.filename}: SHA-256 mismatch`);
    if (bytes.length !== record.size) throw new Error(`${record.filename}: byte length mismatch`);
    requirePng(bytes, record.filename, definition.displayWidth, definition.displayHeight);
  }
  const presentation = JSON.parse(await readFile(presentationPath, "utf8")) as {
    species?: Record<string, { background?: string; border?: string }>;
    icons?: Record<string, { filename?: string; width?: number; height?: number }>;
  };
  if (!presentation.species || Object.keys(presentation.species).length !== 493)
    throw new Error("Presentation must contain all 493 species palettes");
  for (let speciesId = 1; speciesId <= 493; speciesId += 1) {
    const palette = presentation.species[String(speciesId)];
    if (
      !palette ||
      !/^#[\da-f]{6}$/i.test(palette.background ?? "") ||
      !/^#[\da-f]{6}$/i.test(palette.border ?? "")
    ) {
      throw new Error(`Species ${speciesId}: missing valid Bulbapedia palette colors`);
    }
  }
  const requiredKeys = [...iconDefinitions.map(({ key }) => key), ...Object.keys(iconAliases)];
  for (const key of requiredKeys) {
    const aliasSource = iconAliases[key];
    const definition = iconDefinitions.find((candidate) => candidate.key === (aliasSource ?? key));
    const icon = presentation.icons?.[key];
    if (
      !definition ||
      !icon ||
      icon.filename !== `${definition.key}.png` ||
      icon.width !== definition.displayWidth ||
      icon.height !== definition.displayHeight
    ) {
      throw new Error(`Presentation icon '${key}' does not match its Bulbapedia source dimensions`);
    }
  }
  return manifest.icons;
}

const arguments_ = process.argv.slice(2);
if (
  arguments_.length > 1 ||
  arguments_.some((argument) => !["--check", "--palettes-only"].includes(argument))
) {
  throw new Error(
    "Usage: bun run scripts/download-bulbapedia-table-assets.ts [--check|--palettes-only]",
  );
}
const mode = arguments_[0];
const verifiedImages =
  mode === "--check"
    ? await verifyLocalAssets()
    : mode === "--palettes-only"
      ? await refreshPalettes()
      : await downloadAssets();
console.info(
  `${mode === "--check" ? "Verified" : mode === "--palettes-only" ? "Refreshed" : "Downloaded and verified"} ${verifiedImages.length} Bulbapedia ancillary PNGs and 493 species palettes.`,
);
