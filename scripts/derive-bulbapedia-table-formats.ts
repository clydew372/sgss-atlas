// Derives each Bulbapedia location's HeartGold/SoulSilver encounter-table format
// (Catch/header theme, time-of-day header row, and Catch/div section colors) from
// the pinned article revisions collected by the sgss-data producer.
//
//   bun run scripts/derive-bulbapedia-table-formats.ts          # regenerate
//   bun run scripts/derive-bulbapedia-table-formats.ts --check  # verify offline
//
// Article sources: ~/.cache/sgss-data/references/bulbapedia/articles/inventory.tsv.
// Raw-HTML snapshots there are incomplete, so their pinned revisions' wikitext is
// fetched once into ~/.cache/sgss-atlas/references/bulbapedia/wikitext/.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { splitArguments, switchValue } from "./bulbapedia-format-syntax";
import type {
  FormatCatalog,
  LocationPalette,
  SectionKind,
  TableFormat,
  WalkingPresentation,
} from "../src/tableFormats";

type InventoryRow = {
  title: string;
  pageid: string;
  revision_id: string;
  permalink: string;
  source_kind: string;
  source_path: string;
};

/** A Catch/header table while its div and entryhs rows are read. */
type OpenTable = Omit<TableFormat, "covers" | "divs" | "sectionOrder" | "walking"> & {
  covers: string[];
  divs: Partial<Record<SectionKind, string>>;
  sectionOrder: SectionKind[];
  walking?: WalkingPresentation;
  hgss: boolean;
  dividerLabel: string | null;
  walkingCandidates: WalkingPresentation[];
  walkingConflict: boolean;
};
const walkingPresentations: Readonly<Record<string, WalkingPresentation>> = {
  Grass: { label: "Grass", icon: { filename: "grass.png", width: 24, height: 21 } },
  Cave: { label: "Cave", icon: { filename: "cave.png", width: 46, height: 46 } },
  Building: { label: "Walking", icon: { filename: "building.png", width: 20, height: 15 } },
};
const nonWalkingEntryTypes: Readonly<Record<string, true>> = {
  Surf: true,
  "Fish Old": true,
  "Fish Good": true,
  "Fish Super": true,
  "Rock Smash": true,
  Fake: true,
  Gift: true,
  Starter: true,
  Swarm: true,
  Prize: true,
  Egg: true,
  Dome: true,
  Helix: true,
  Amber: true,
  Root: true,
  Claw: true,
  Skull: true,
  Armor: true,
  Trade: true,
  Special: true,
  Pichu: true,
  Enigma: true,
  Hoenn: true,
  Sinnoh: true,
  Headbutt: true,
  Bug: true,
};
const stairsPresentation = {
  icon: { filename: "stairs.png", width: 20, height: 28 },
} as const;
const floorLabel = /^(?:B?\d+F)(?:-B?\d+F)?$/;
const articleRoot = join(homedir(), ".cache/sgss-data/references/bulbapedia/articles");
const cacheRoot = join(homedir(), ".cache/sgss-atlas/references/bulbapedia");
const outputPath = join(process.cwd(), "src/bulbapediaTableFormats.json");
const api = "https://bulbapedia.bulbagarden.net/w/api.php";
const userAgent = "SGSS Atlas Bulbapedia table format collector (local development project)";
const fallbackTheme = "road"; // Template:Catch/header's own default for {{{1}}}.
// Section headings that group a location's tables by game rather than place.
const genericHeadings: Record<string, true> = {
  pokémon: true,
  "generation iv": true,
  "in the games": true,
  "in the core series games": true,
  "pokémon heartgold and soulsilver": true,
  "heartgold and soulsilver": true,
};
const colorTemplates = {
  dark: "Template:Locationcolor/dark",
  med: "Template:Locationcolor/med",
  light: "Template:Locationcolor/light",
  text: "Template:Locationcolor/text",
} as const;
const checkOnly = process.argv.includes("--check");

/** Property of a parsed JSON value, or undefined when the shape differs. */
function field(value: unknown, key: string | number): unknown {
  return typeof value === "object" && value !== null
    ? (Reflect.get(value, key) as unknown)
    : undefined;
}

function readRevision(document: unknown, label: string): { revid: number; content: string } {
  const pages = field(field(document, "query"), "pages");
  const page: unknown =
    typeof pages === "object" && pages !== null ? Object.values(pages)[0] : undefined;
  const revision = field(field(page, "revisions"), 0);
  const revid = field(revision, "revid");
  const content = field(field(field(revision, "slots"), "main"), "*");
  if (typeof revid !== "number" || typeof content !== "string") {
    throw new Error(`${label}: no revision content`);
  }
  return { revid, content };
}

async function cachedRevision(
  file: string,
  query: Record<string, string>,
): Promise<{ revid: number; content: string }> {
  const path = join(cacheRoot, file);
  let body: string;
  try {
    body = await readFile(path, "utf8");
  } catch {
    if (checkOnly) throw new Error(`${path} is missing; run without --check to fetch it`);
    const params = new URLSearchParams({
      action: "query",
      prop: "revisions",
      rvprop: "ids|timestamp|content",
      rvslots: "main",
      format: "json",
      ...query,
    });
    const response = await fetch(`${api}?${params.toString()}`, {
      headers: { "user-agent": userAgent },
    });
    if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
    body = await response.text();
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, body);
  }
  return readRevision(JSON.parse(body), file);
}

async function articleWikitext(row: InventoryRow): Promise<string> {
  const revision =
    row.source_kind === "mediawiki-revision-json"
      ? readRevision(
          JSON.parse(await readFile(join(articleRoot, row.source_path), "utf8")),
          row.source_path,
        )
      : await cachedRevision(`wikitext/${row.revision_id}.json`, { revids: row.revision_id });
  if (String(revision.revid) !== row.revision_id) {
    throw new Error(`${row.title}: revision ${revision.revid} is not pinned ${row.revision_id}`);
  }
  return revision.content;
}

type Token =
  | { kind: "heading"; level: number; text: string }
  | { kind: "template"; name: string; positional: string[] };

function plainHeading(text: string): string {
  return text
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/'{2,}/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

/** Headings and Catch/* template calls in document order. */
function tokens(wikitext: string): Token[] {
  const found: Token[] = [];
  const pattern = /^(={2,6})\s*(.*?)\s*\1\s*$|\{\{\s*[Cc]atch\/([a-z0-9]+)/gm;
  for (const match of wikitext.matchAll(pattern)) {
    if (match[1] !== undefined) {
      found.push({ kind: "heading", level: match[1].length, text: plainHeading(match[2] ?? "") });
      continue;
    }
    let depth = 0;
    let end = match.index;
    for (; end < wikitext.length; end += 1) {
      if (wikitext.startsWith("{{", end)) {
        depth += 1;
        end += 1;
      } else if (wikitext.startsWith("}}", end)) {
        depth -= 1;
        end += 1;
        if (depth === 0) break;
      }
    }
    const inner = wikitext.slice(match.index + 2, end - 1);
    const [, ...rest] = splitArguments(inner);
    const positional: string[] = [];
    for (const argument of rest) {
      const equals = /^\s*([\w ]+?)\s*=([\s\S]*)$/.exec(argument);
      if (!equals) positional.push(argument.trim());
    }
    found.push({ kind: "template", name: (match[3] ?? "").toLowerCase(), positional });
  }
  return found;
}

function divCategory(label: string): SectionKind | null {
  if (/swarm/i.test(label)) return "swarm";
  if (/^surfing/i.test(label)) return "surf";
  if (/^fishing/i.test(label)) return "fishing";
  if (/^rock smash/i.test(label)) return "rock_smash";
  if (/^special/i.test(label)) return "special";
  return null;
}

/** Expands source floor ranges so each rendered floor selects the exact table. */
function coveredLabels(heading: readonly string[]): string[] {
  const last = heading.at(-1);
  if (last === undefined) return [];
  return last
    .split(/\s*,\s*|\s+and\s+/)
    .flatMap((part) => {
      const range = /^(B?)(\d+)F-(B?)(\d+)F$/.exec(part);
      if (range === null) return [part];
      const [, firstPrefix, firstNumber, lastPrefix, lastNumber] = range;
      const first = Number(firstNumber);
      const end = Number(lastNumber);
      if (firstPrefix !== lastPrefix || end < first) return [part];
      return Array.from(
        { length: end - first + 1 },
        (_, index) => `${firstPrefix}${first + index}F`,
      );
    })
    .filter((part) => part.length > 0);
}
function walkingPresentationFor(
  label: string,
  dividerLabel: string | null,
  heading: readonly string[],
): WalkingPresentation | null {
  const known = walkingPresentations[label];
  if (known !== undefined) return known;
  if (!floorLabel.test(label)) return null;
  if (dividerLabel !== label && heading.at(-1) !== label) return null;
  return { label, icon: stairsPresentation.icon };
}

function hgssTables(wikitext: string, row: InventoryRow): TableFormat[] {
  const tables: TableFormat[] = [];
  const headings: { level: number; text: string }[] = [];
  let open: OpenTable | null = null;
  for (const token of tokens(wikitext)) {
    if (token.kind === "heading") {
      while ((headings.at(-1)?.level ?? 0) >= token.level) headings.pop();
      headings.push({ level: token.level, text: token.text });
      continue;
    }
    if (token.name === "header") {
      const heading = headings
        .map(({ text }) => text)
        .filter((text) => genericHeadings[text.toLowerCase()] !== true);
      open = {
        heading,
        covers: coveredLabels(heading),
        theme: (token.positional[0] || fallbackTheme).toLowerCase(),
        timeRow: (token.positional[1] || "yes") === "yes",
        divs: {},
        sectionOrder: [],
        source: row.permalink,
        hgss: false,
        dividerLabel: null,
        walkingCandidates: [],
        walkingConflict: false,
      };
    } else if (open === null) {
      continue;
    } else if (token.name === "div") {
      const label = token.positional[1] || "Special";
      open.dividerLabel = label;
      if (floorLabel.test(label)) {
        for (const floor of coveredLabels([label])) {
          if (!open.covers.includes(floor)) open.covers.push(floor);
        }
      }
      const category = divCategory(label);
      if (category !== null && open.divs[category] === undefined) {
        open.divs[category] = (token.positional[0] || fallbackTheme).toLowerCase();
        open.sectionOrder.push(category);
      }
    } else if (token.name === "entryhs") {
      open.hgss = true;
      const walkingLabel = token.positional[4] ?? "Grass";
      const walking = walkingPresentationFor(walkingLabel, open.dividerLabel, open.heading);
      if (walking !== null) {
        open.walkingCandidates.push(walking);
        if (floorLabel.test(walking.label)) {
          for (const floor of coveredLabels([walking.label])) {
            if (!open.covers.includes(floor)) open.covers.push(floor);
          }
        }
      } else if (nonWalkingEntryTypes[walkingLabel] !== true) {
        open.walkingConflict = true;
      }
    } else if (token.name === "footer") {
      if (open.hgss) {
        const signatures = new Set(
          open.walkingCandidates.map((walking) => JSON.stringify(walking)),
        );
        const walking = open.walkingCandidates[0];
        if (!open.walkingConflict && signatures.size === 1 && walking !== undefined)
          open.walking = walking;
        const {
          hgss: _hgss,
          dividerLabel: _dividerLabel,
          walkingCandidates: _walkingCandidates,
          walkingConflict: _walkingConflict,
          ...table
        } = open;
        tables.push(table);
      }
      open = null;
    }
  }
  return tables;
}

/** Current template wikitext, cached by title so --check stays offline. */
function cachedTemplate(title: string): Promise<{ revid: number; content: string }> {
  return cachedRevision(`templates/${title.replace(/[^A-Za-z0-9]+/g, "_")}.json`, {
    titles: title,
  });
}

async function templateValue(title: string): Promise<{ value: string; revid: number }> {
  const revision = await cachedTemplate(title);
  const value = /<\/noinclude>([0-9A-Fa-f]{6})<noinclude>/.exec(revision.content)?.[1];
  if (value === undefined) throw new Error(`${title}: no color value`);
  return { value: value.toUpperCase(), revid: revision.revid };
}

const inventory = (await readFile(join(articleRoot, "inventory.tsv"), "utf8"))
  .trimEnd()
  .split("\n");
const columns = (inventory[0] ?? "").split("\t");
const rows = inventory.slice(1).map((line) => {
  const values = line.split("\t");
  return Object.fromEntries(
    columns.map((column, index) => [column, values[index] ?? ""]),
  ) as InventoryRow;
});

const pages: Record<
  string,
  {
    title: string;
    revision_id: string;
    source_path: string;
    wikitext_sha256: string;
    default: TableFormat | null;
    tables: TableFormat[];
  }
> = {};
for (const row of rows) {
  const wikitext = await articleWikitext(row);
  const tables = hgssTables(wikitext, row);
  const [first] = tables;
  if (first === undefined) {
    pages[row.pageid] = {
      title: row.title,
      revision_id: row.revision_id,
      source_path: row.source_path,
      wikitext_sha256: createHash("sha256").update(wikitext).digest("hex"),
      default: null,
      tables,
    };
    continue;
  }
  // A zone no section heading selects gets the article's table format when its
  // tables agree; otherwise the article's own Infobox location type.
  const infoboxType = /\{\{Infobox location[\s\S]*?\n\s*\|\s*type\s*=\s*([^\n|}]*)/i
    .exec(wikitext)?.[1]
    ?.trim()
    .toLowerCase();
  const agreed = tables.every(({ theme }) => theme === first.theme);
  if (!agreed && !infoboxType) throw new Error(`${row.title}: tables disagree and no infobox type`);
  pages[row.pageid] = {
    title: row.title,
    revision_id: row.revision_id,
    source_path: row.source_path,
    wikitext_sha256: createHash("sha256").update(wikitext).digest("hex"),
    default:
      agreed || infoboxType === undefined
        ? first
        : {
            heading: [],
            covers: [],
            theme: infoboxType,
            timeRow: tables.every(({ timeRow }) => timeRow),
            divs: {},
            sectionOrder: [],
            source: row.permalink,
          },
    tables,
  };
}

const sources: Record<string, number> = {};
for (const name of ["header", "div", "footer", "entryhs"]) {
  const title = `Template:Catch/${name}`;
  const revision = await cachedTemplate(title);
  sources[title] = revision.revid;
}
const switches = Object.fromEntries(
  await Promise.all(
    Object.entries(colorTemplates).map(async ([shade, title]) => {
      const revision = await cachedTemplate(title);
      sources[title] = revision.revid;
      return [shade, revision.content] as const;
    }),
  ),
) as Record<keyof typeof colorTemplates, string>;
const typeSuffix = { dark: " color dark", med: " color", light: " color light" } as const;
const themes = new Set([fallbackTheme, "water"]);
for (const page of Object.values(pages)) {
  for (const table of page.default === null ? page.tables : [page.default, ...page.tables]) {
    themes.add(table.theme);
    for (const type of Object.values(table.divs)) themes.add(type);
  }
}
const palettes: Record<string, LocationPalette> = {};
for (const theme of [...themes].sort()) {
  const palette: { -readonly [Shade in keyof LocationPalette]?: string } = {};
  for (const shade of ["dark", "med", "light"] as const) {
    const direct = switchValue(switches[shade], theme);
    if (direct !== null) {
      palette[shade] = direct.toUpperCase();
      continue;
    }
    // Locationcolor falls back to {{<type> color[ dark| light]}} for non-location keys.
    const title = `Template:${theme.charAt(0).toUpperCase()}${theme.slice(1)}${typeSuffix[shade]}`;
    const { value, revid } = await templateValue(title);
    sources[title] = revid;
    palette[shade] = value;
  }
  palette.text = (switchValue(switches.text, theme) ?? "000000").toUpperCase();
  palettes[theme] = palette as LocationPalette;
}
const tableCount = Object.values(pages).reduce((count, page) => count + page.tables.length, 0);
const tablePageCount = Object.values(pages).filter((page) => page.tables.length > 0).length;

// Typed against the consumer's schema so a catalog shape change fails typecheck here.
const catalog: FormatCatalog = { fallbackTheme, palettes, pages };

const output = `${JSON.stringify(
  {
    description:
      "HeartGold/SoulSilver Catch/header, Catch/div, Catch/entryhs walking presentation, and Locationcolor formats per pinned Bulbapedia article; generated by scripts/derive-bulbapedia-table-formats.ts.",
    inventorySha256: createHash("sha256")
      .update(await readFile(join(articleRoot, "inventory.tsv")))
      .digest("hex"),
    templateRevisions: Object.fromEntries(Object.entries(sources).sort()),
    fallbackTheme: catalog.fallbackTheme,
    palettes: catalog.palettes,
    pages: catalog.pages,
  },
  null,
  2,
)}\n`;

if (checkOnly) {
  // Compare values, not bytes: the repository formatter owns the file's layout.
  const committed: unknown = JSON.parse(await readFile(outputPath, "utf8"));
  if (JSON.stringify(committed) !== JSON.stringify(JSON.parse(output))) {
    throw new Error(`${outputPath} is stale; regenerate it`);
  }
  console.info(
    `Verified ${rows.length} articles: ${tableCount} HGSS tables on ${tablePageCount} pages.`,
  );
} else {
  await writeFile(outputPath, output);
  console.info(
    `Wrote ${rows.length} articles: ${tableCount} HGSS tables on ${tablePageCount} pages.`,
  );
}
