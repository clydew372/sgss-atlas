/**
 * Validate the SGSS Atlas knowledge bundle against OKF v0.3 §11 and project
 * rules in `docs/knowledge/workflow/okf-policy.md`. Exit code 0 means valid; 1
 * means violations were reported. This deterministic check runs in the verify
 * gate and pre-commit hook.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative, resolve } from "node:path";

import { parse as parseYaml } from "yaml";

/** Repository-relative bundle root. */
const BUNDLE_ROOT = "docs/knowledge";

/** Filenames excluded from concept-document validation. */
const RESERVED: Record<string, true> = { "index.md": true, "log.md": true };

/** Actor syntax from OKF §7. */
const ACTOR = /^(?:oh-my-pi|human|process):?\/?[A-Za-z0-9._-]+$/;

/**
 * RFC 3339 date-time with an explicit offset. OKF v0.3 §5 also admits a bare
 * date; the project requires the date-time form so timestamps compare exactly.
 */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Date heading syntax for `log.md` (OKF §9). */
const LOG_DATE = /^##\s+\d{4}-\d{2}-\d{2}\s*$/;

/** Allowed values for the `type` field. */
const VOCABULARY = [
  "Architecture",
  "Attested Computation",
  "Baseline",
  "Data Classification",
  "Defect Taxonomy",
  "Domain Note",
  "Interface Contract",
  "Model",
  "Performance Budget",
  "Prototype Result",
  "Reference Audit",
  "Requirement",
  "Runbook",
  "Suppression Record",
  "System Concept",
  "Workflow",
  "Workflow Decision",
] as const;

/** Required frontmatter keys for every concept, per project policy. */
const COMMON_REQUIRED = ["title", "description", "generated"] as const;

interface TypeRule {
  /** Frontmatter keys that must be present. */
  readonly keys?: readonly string[];
  /** Required headings, at any level from `#` to `###`. */
  readonly headings?: readonly string[];
  /** Required body substrings, matched after whitespace removal. */
  readonly text?: readonly string[];
}

const TYPE_RULES: Readonly<Record<string, TypeRule>> = {
  "Attested Computation": {
    keys: ["runtime", "executor", "attester", "stale_after"],
  },
  "Performance Budget": {
    keys: ["metric", "threshold"],
  },
  "Prototype Result": {
    headings: ["Numbers", "Limits"],
  },
  "Reference Audit": {
    text: ["| Claim worth keeping | Already enforced by harness? (cite mechanism) |"],
  },
  Requirement: {
    headings: ["Oracle", "Acceptance"],
  },
  Architecture: {
    headings: ["Testability"],
  },
  "Suppression Record": {
    keys: ["reason"],
  },
  "Workflow Decision": {
    headings: ["Winner", "How the loser's purpose survives", "Enforced where"],
  },
};

interface Violation {
  readonly file: string;
  readonly message: string;
}

function splitFrontmatter(text: string): { frontmatter: string; body: string } | undefined {
  if (!text.startsWith("---\n")) {
    return undefined;
  }
  const end = text.indexOf("\n---", 3);
  if (end < 0) {
    return undefined;
  }
  return { frontmatter: text.slice(4, end), body: text.slice(end + 4) };
}

function markdownFiles(root: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      found.push(...markdownFiles(path));
    } else if (entry.name.endsWith(".md")) {
      found.push(path);
    }
  }
  return found.sort();
}

function at(source: unknown, ...path: readonly string[]): unknown {
  let current: unknown = source;
  for (const key of path) {
    if (typeof current !== "object" || current === null) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** Normalize `verified` to a list, as required by OKF §5.2. */
function verifiedEntries(value: unknown): readonly unknown[] {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function isFilledText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Validate a `generated` or `verified[]` entry. */
function checkActor(entry: unknown, where: string, file: string, out: Violation[]): void {
  const by = at(entry, "by");
  const timestamp = at(entry, "at");
  const actor = typeof by === "string" ? by.trim() : "";
  const instant = typeof timestamp === "string" ? timestamp.trim() : "";
  if (actor.length === 0 || !ACTOR.test(actor)) {
    out.push({ file, message: `${where}.by is not a valid actor string` });
  }
  if (instant.length === 0 || !INSTANT.test(instant)) {
    out.push({ file, message: `${where}.at is not an ISO 8601 instant with an offset` });
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Explanation appended when a target uses an unsupported form. */
const ACCEPTED_FORMS =
  "OKF §6.2 accepts an absolute URL, a bundle-relative path, or a relative path; a source outside this repository is a scope: descriptor";

type Target =
  | { readonly kind: "path"; readonly path: string }
  | { readonly kind: "external" }
  | { readonly kind: "unsupported" };

/**
 * Classify a link or resource target. Repository paths must resolve; absolute
 * URLs and `scope:` descriptors (§5.1) are external. `file:` targets are
 * rejected because they are host-dependent and not portable.
 */
function classifyTarget(fromFile: string, target: string): Target {
  const withoutAnchor = target.split("#")[0] ?? "";
  if (/^file:/i.test(withoutAnchor)) {
    return { kind: "unsupported" };
  }
  if (withoutAnchor.length === 0 || /^[a-z][a-z0-9+.-]*:/i.test(withoutAnchor)) {
    return { kind: "external" };
  }
  if (withoutAnchor.startsWith("/")) {
    return { kind: "path", path: resolve(BUNDLE_ROOT, `.${withoutAnchor}`) };
  }
  return { kind: "path", path: resolve(dirname(fromFile), withoutAnchor) };
}

function validateConcept(file: string, text: string, out: Violation[]): void {
  const split = splitFrontmatter(text);
  if (split === undefined) {
    out.push({ file, message: "no parseable frontmatter block" });
    return;
  }

  let parsed: unknown;
  try {
    parsed = parseYaml(split.frontmatter) as unknown;
  } catch (error) {
    out.push({ file, message: `frontmatter is not valid YAML: ${String(error)}` });
    return;
  }

  const type = at(parsed, "type");
  if (!isFilledText(type)) {
    out.push({ file, message: "frontmatter has no non-empty type" });
    return;
  }

  const typeName = type;
  if (!(VOCABULARY as readonly string[]).includes(typeName)) {
    out.push({ file, message: `type "${typeName}" is not in the project vocabulary` });
  }

  for (const key of COMMON_REQUIRED) {
    if (at(parsed, key) === undefined) {
      out.push({ file, message: `missing required key "${key}"` });
    }
  }

  checkActor(at(parsed, "generated"), "generated", file, out);

  const status = at(parsed, "status");
  const verifications = verifiedEntries(at(parsed, "verified"));
  if (status === "stable" && verifications.length === 0) {
    out.push({ file, message: "status: stable requires at least one verified entry" });
  }
  for (const [index, entry] of verifications.entries()) {
    checkActor(entry, `verified[${String(index)}]`, file, out);
  }

  const supersededBy = at(parsed, "superseded_by");
  if (supersededBy !== undefined && supersededBy !== null) {
    if (status !== "deprecated") {
      out.push({
        file,
        message: "superseded_by is meaningful only with status: deprecated (OKF §5.4)",
      });
    }
    const target = isFilledText(supersededBy) ? classifyTarget(file, supersededBy) : undefined;
    if (target?.kind !== "path" || !existsSync(target.path)) {
      out.push({
        file,
        message: `superseded_by does not resolve to a bundle file: ${JSON.stringify(supersededBy)}`,
      });
    }
  }

  const staleAfter = at(parsed, "stale_after");
  if (staleAfter !== undefined && (!isFilledText(staleAfter) || !INSTANT.test(staleAfter))) {
    out.push({ file, message: "stale_after is not an ISO 8601 instant with an offset" });
  }

  const rule = TYPE_RULES[typeName];
  if (rule === undefined) {
    return;
  }

  for (const key of rule.keys ?? []) {
    if (at(parsed, key) === undefined) {
      out.push({ file, message: `type "${typeName}" requires key "${key}"` });
    }
  }
  for (const heading of rule.headings ?? []) {
    const pattern = new RegExp(`^#{1,3}\\s+${escapeRegExp(heading)}\\b`, "m");
    if (!pattern.test(split.body)) {
      out.push({ file, message: `type "${typeName}" requires a "${heading}" section` });
    }
  }
  for (const literal of rule.text ?? []) {
    // Ignore whitespace differences, including Markdown table-cell padding.
    const squashedBody = split.body.replace(/\s+/g, "");
    const squashedLiteral = literal.replace(/\s+/g, "");
    if (!squashedBody.includes(squashedLiteral)) {
      out.push({ file, message: `type "${typeName}" requires body text "${literal}"` });
    }
  }
}

function validateIndex(file: string, text: string, out: Violation[]): void {
  const isRoot = normalize(file) === normalize(join(BUNDLE_ROOT, "index.md"));
  if (text.startsWith("---\n")) {
    if (!isRoot) {
      out.push({ file, message: "only the bundle-root index.md may carry frontmatter" });
      return;
    }
    const split = splitFrontmatter(text);
    const parsed = split === undefined ? undefined : (parseYaml(split.frontmatter) as unknown);
    const version = at(parsed, "okf_version");
    if (String(version) !== "0.3") {
      out.push({ file, message: 'bundle-root index.md must declare okf_version: "0.3"' });
    }
  }

  const links = [...text.matchAll(/^\*\s+\[[^\]]*\]\(([^)]+)\)/gm)].map((match) => match[1] ?? "");
  if (links.length === 0) {
    out.push({ file, message: "index.md lists no entries" });
  }

  if (!isRoot) {
    validateIndexPreviews(file, text, out);
  }

  for (const link of links) {
    const classified = classifyTarget(file, link);
    if (classified.kind === "unsupported") {
      out.push({
        file,
        message: `index entry is not an accepted form: ${link}; ${ACCEPTED_FORMS}`,
      });
    } else if (classified.kind === "path" && !existsSync(classified.path)) {
      out.push({ file, message: `index entry points at a missing path: ${link}` });
    }
  }
}

/**
 * A category index previews each direct concept with that concept's own
 * `title` and `description` (OKF §8), so a preview cannot drift from the
 * concept it routes to. The bundle-root index is a task router and is exempt.
 */
function validateIndexPreviews(file: string, text: string, out: Violation[]): void {
  for (const match of text.matchAll(/^\*\s+\[([^\]]*)\]\(([^)#\s/]+\.md)\)(?:\s+-\s+(.*))?$/gm)) {
    const [, label, target, preview] = match;
    if (label === undefined || target === undefined || RESERVED[target] === true) {
      continue;
    }
    const conceptFile = join(dirname(file), target);
    if (!existsSync(conceptFile)) {
      continue;
    }
    const split = splitFrontmatter(readFileSync(conceptFile, "utf8"));
    let parsed: unknown;
    try {
      parsed = split === undefined ? undefined : (parseYaml(split.frontmatter) as unknown);
    } catch {
      continue;
    }
    const title = at(parsed, "title");
    const description = at(parsed, "description");
    if (isFilledText(title) && label !== title) {
      out.push({ file, message: `entry label for ${target} must be its title "${title}"` });
    }
    if (isFilledText(description) && preview?.trim() !== description) {
      out.push({ file, message: `entry preview for ${target} must be its description` });
    }
  }
}

function validateLog(file: string, text: string, out: Violation[]): void {
  if (text.startsWith("---\n")) {
    out.push({ file, message: "log.md must not carry frontmatter" });
    return;
  }

  const dates = text
    .split("\n")
    .filter((line) => line.startsWith("## "))
    .map((line) => line.trim());
  if (dates.length === 0) {
    out.push({ file, message: "log.md has no date headings" });
    return;
  }

  for (const heading of dates) {
    if (!LOG_DATE.test(heading)) {
      out.push({ file, message: `log.md heading is not ISO 8601: ${heading}` });
    }
  }

  const ordered = [...dates].sort((left, right) => right.localeCompare(left));
  if (dates.join("|") !== ordered.join("|")) {
    out.push({ file, message: "log.md date headings are not newest-first" });
  }
}

/** Ensure every concept appears in its directory index. */
function validateIndexFreshness(files: readonly string[], out: Violation[]): void {
  const directories = new Set(files.map((file) => dirname(file)));

  for (const directory of directories) {
    const indexFile = join(directory, "index.md");
    if (!existsSync(indexFile)) {
      const concepts = files.filter(
        (file) => dirname(file) === directory && RESERVED[relative(directory, file)] !== true,
      );
      if (concepts.length > 0) {
        out.push({ file: indexFile, message: "directory has concepts but no index.md" });
      }
      continue;
    }

    const text = readFileSync(indexFile, "utf8");
    for (const file of files) {
      if (dirname(file) !== directory || RESERVED[relative(directory, file)] === true) {
        continue;
      }
      if (!text.includes(relative(directory, file))) {
        out.push({ file: indexFile, message: `index does not list ${relative(directory, file)}` });
      }
    }
  }
}

/** Ensure in-bundle links and resource paths resolve. */
function validateLinks(file: string, text: string, out: Violation[]): void {
  const split = splitFrontmatter(text);
  const body = split === undefined ? text : split.body;

  for (const match of body.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1];
    if (target === undefined) {
      continue;
    }
    const classified = classifyTarget(file, target);
    if (classified.kind === "unsupported") {
      out.push({
        file,
        message: `link target is not an accepted form: ${target}; ${ACCEPTED_FORMS}`,
      });
    } else if (classified.kind === "path" && !existsSync(classified.path)) {
      out.push({ file, message: `link target does not resolve: ${target}` });
    }
  }

  if (split === undefined) {
    return;
  }
  let parsed: unknown;
  try {
    parsed = parseYaml(split.frontmatter) as unknown;
  } catch {
    return;
  }

  const resources: string[] = [];
  const own = at(parsed, "resource");
  if (isFilledText(own)) {
    resources.push(own);
  }

  // OKF §5.1 requires each `sources` entry to include `resource`.
  const sources = at(parsed, "sources");
  if (sources !== undefined) {
    if (!Array.isArray(sources)) {
      out.push({ file, message: "sources must be a list" });
    } else {
      for (const [index, entry] of sources.entries()) {
        const source = at(entry, "resource");
        if (!isFilledText(source)) {
          out.push({
            file,
            message: `sources[${String(index)}] has no resource; OKF §5.1 requires one`,
          });
          continue;
        }
        resources.push(source);
      }
    }
  }

  for (const target of resources) {
    const classified = classifyTarget(file, target);
    if (classified.kind === "unsupported") {
      out.push({
        file,
        message: `resource is not an accepted form: ${target}; ${ACCEPTED_FORMS}`,
      });
    } else if (classified.kind === "path" && !existsSync(classified.path)) {
      out.push({ file, message: `resource does not resolve: ${target}` });
    }
  }
}

/** Validate the bundle and report all violations. */
function main(): number {
  if (!existsSync(BUNDLE_ROOT) || !statSync(BUNDLE_ROOT).isDirectory()) {
    console.error(`bundle root not found: ${BUNDLE_ROOT}`);
    return 1;
  }

  const violations: Violation[] = [];
  const files = markdownFiles(BUNDLE_ROOT);

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const name = file.slice(file.lastIndexOf("/") + 1);

    if (name === "index.md") {
      validateIndex(file, text, violations);
      continue;
    }
    if (name === "log.md") {
      validateLog(file, text, violations);
      continue;
    }

    validateConcept(file, text, violations);
    validateLinks(file, text, violations);
  }

  validateIndexFreshness(files, violations);

  if (violations.length > 0) {
    console.error(`OKF validation FAILED: ${String(violations.length)} violation(s)`);
    for (const violation of violations) {
      console.error(`  ${violation.file}: ${violation.message}`);
    }
    return 1;
  }

  console.log(`OKF validation PASSED: ${String(files.length)} file(s) checked`);
  return 0;
}

process.exitCode = main();
