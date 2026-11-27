/**
 * Fail when a relative link in the repository's Markdown names a file that
 * does not exist, or a heading that the linked Markdown file does not have, so
 * moving, deleting or retitling a section cannot leave dangling links behind.
 * External URLs are not fetched.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

// `[text](target)` or `[text](target "title")`; the target has no spaces.
const INLINE_LINK = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const FENCED_BLOCK = /^```[\s\S]*?^```/gm;
const HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/gm;
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * GitHub's heading anchor: lowercase, punctuation dropped, spaces turned into
 * hyphens, and a `-1`, `-2`, ... suffix on repeated headings.
 */
function headingAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  const seenCounts = new Map<string, number>();
  for (const [, heading = ""] of markdown.matchAll(HEADING)) {
    const slug = heading
      .replace(/`/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replace(/ /g, "-");
    const seenCount = seenCounts.get(slug) ?? 0;
    anchors.add(seenCount === 0 ? slug : `${slug}-${String(seenCount)}`);
    seenCounts.set(slug, seenCount + 1);
  }
  return anchors;
}

const listing = spawnSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "--", "*.md", ":!:vendor/**"],
  { encoding: "utf8" },
);
if (listing.status !== 0) {
  throw new Error(`git ls-files failed: ${listing.stderr.trim()}`);
}
const documents = listing.stdout.split("\n").filter((path) => path.length > 0);

const proseByDocument = new Map<string, string>();
const proseOf = (document: string): string => {
  let prose = proseByDocument.get(document);
  if (prose === undefined) {
    prose = readFileSync(document, "utf8").replace(FENCED_BLOCK, "");
    proseByDocument.set(document, prose);
  }
  return prose;
};

const brokenLinks: string[] = [];
let checkedCount = 0;
for (const document of documents) {
  for (const [, target = ""] of proseOf(document).matchAll(INLINE_LINK)) {
    if (URL_SCHEME.test(target)) continue;
    const [encodedPath = "", anchor] = target.split("#");
    const path = decodeURIComponent(encodedPath);
    const linkedFile = path.length === 0 ? document : normalize(join(dirname(document), path));
    checkedCount += 1;
    if (!existsSync(linkedFile)) {
      brokenLinks.push(`${document}: ${target} (no such file)`);
    } else if (
      anchor !== undefined &&
      linkedFile.endsWith(".md") &&
      statSync(linkedFile).isFile() &&
      !headingAnchors(proseOf(linkedFile)).has(anchor)
    ) {
      brokenLinks.push(`${document}: ${target} (no such heading)`);
    }
  }
}

if (brokenLinks.length > 0) {
  console.error(`Broken documentation links (${String(brokenLinks.length)}):`);
  for (const link of brokenLinks) console.error(`  ${link}`);
  process.exit(1);
}
console.info(
  `Checked ${String(checkedCount)} relative links in ${String(documents.length)} Markdown files.`,
);
