/**
 * Validate the SGSS Atlas knowledge bundle against OKF v0.3 §11 and project
 * rules in `docs/knowledge/workflow/okf-policy.md`. Exit code 0 means valid; 1
 * means violations were reported. This deterministic check runs in the verify
 * gate and pre-commit hook.
 */

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import { parse as parseYaml } from "yaml";

const BUNDLE_ROOT = "docs/knowledge";
const ROOT_INDEX = join(BUNDLE_ROOT, "index.md");

/** Actor syntax from OKF §7. */
const ACTOR = /^(?:oh-my-pi|human|process):?\/?[A-Za-z0-9._-]+$/;

/**
 * RFC 3339 date-time with an explicit offset. OKF v0.3 §5 also admits a bare
 * date; the project requires the date-time form so timestamps compare exactly.
 */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Allowed values for the `type` field. */
const VOCABULARY = new Set([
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
  "Requirement",
  "Runbook",
  "Suppression Record",
  "System Concept",
  "Workflow",
  "Workflow Decision",
]);

/** Frontmatter keys and `#`–`###` headings a type requires beyond the common keys. */
const TYPE_RULES: Readonly<Record<string, { keys?: string[]; headings?: string[] }>> = {
  "Attested Computation": { keys: ["runtime", "executor", "attester", "stale_after"] },
  "Performance Budget": { keys: ["metric", "threshold"] },
  "Prototype Result": { headings: ["Numbers", "Limits"] },
  Requirement: { headings: ["Oracle", "Acceptance"] },
  Architecture: { headings: ["Testability"] },
  "Suppression Record": { keys: ["reason"] },
  "Workflow Decision": {
    headings: ["Winner", "How the loser's purpose survives", "Enforced where"],
  },
};

/** Explanation appended when a target uses an unsupported form. */
const ACCEPTED_FORMS =
  "OKF §6.2 accepts an absolute URL, a bundle-relative path, or a relative path; a source outside this repository is a scope: descriptor";

type Frontmatter = Partial<Record<string, unknown>>;
type Doc = { text: string; body: string } & (
  | { data: Frontmatter }
  | { data: undefined; problem: string }
);

const violations: string[] = [];

function report(file: string, message: string): void {
  violations.push(`${file}: ${message}`);
}

function readDoc(file: string): Doc {
  const text = readFileSync(file, "utf8");
  const end = text.startsWith("---\n") ? text.indexOf("\n---", 3) : -1;
  if (end < 0)
    return { text, body: text, data: undefined, problem: "no parseable frontmatter block" };
  const body = text.slice(end + 4);
  try {
    const data: unknown = parseYaml(text.slice(4, end));
    return { text, body, data: typeof data === "object" && data !== null ? data : {} };
  } catch (error) {
    return {
      text,
      body,
      data: undefined,
      problem: `frontmatter is not valid YAML: ${String(error)}`,
    };
  }
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function checkInstant(file: string, value: unknown, where: string): void {
  if (typeof value !== "string" || !INSTANT.test(value.trim())) {
    report(file, `${where} is not an ISO 8601 instant with an offset`);
  }
}

/** Validate a `generated` or `verified[]` entry. */
function checkStamp(file: string, entry: unknown, where: string): void {
  const { by, at } = (entry ?? {}) as Frontmatter;
  if (typeof by !== "string" || !ACTOR.test(by.trim())) {
    report(file, `${where}.by is not a valid actor string`);
  }
  checkInstant(file, at, `${where}.at`);
}

/** The repository path a target names; absolute URLs, `scope:` descriptors (§5.1) and bare anchors name none. */
function targetPath(file: string, target: string): string | undefined {
  const path = target.split("#")[0] ?? "";
  if (path === "" || /^[a-z][a-z0-9+.-]*:/i.test(path)) return undefined;
  return path.startsWith("/") ? join(BUNDLE_ROOT, path) : join(dirname(file), path);
}

/** Repository paths must exist; `file:` targets are rejected because they are host-dependent. */
function checkTarget(file: string, target: string, what: string): void {
  const path = targetPath(file, target);
  if (/^file:/i.test(target)) {
    report(file, `${what} is not an accepted form: ${target}; ${ACCEPTED_FORMS}`);
  } else if (path !== undefined && !existsSync(path)) {
    report(file, `${what} does not resolve: ${target}`);
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function validateConcept(file: string, doc: Doc): void {
  if (doc.data === undefined) {
    report(file, doc.problem);
    return;
  }
  const data = doc.data;
  const type = data["type"];
  if (!isText(type)) {
    report(file, "frontmatter has no non-empty type");
    return;
  }
  if (!VOCABULARY.has(type)) report(file, `type "${type}" is not in the project vocabulary`);
  for (const key of ["title", "description", "generated"]) {
    if (data[key] === undefined) report(file, `missing required key "${key}"`);
  }
  checkStamp(file, data["generated"], "generated");

  const status = data["status"];
  const verified =
    data["verified"] === undefined || data["verified"] === null ? [] : [data["verified"]].flat();
  if (status === "stable" && verified.length === 0) {
    report(file, "status: stable requires at least one verified entry");
  }
  for (const [index, entry] of verified.entries()) {
    checkStamp(file, entry, `verified[${String(index)}]`);
  }

  const supersededBy = data["superseded_by"];
  if (supersededBy !== undefined && supersededBy !== null) {
    if (status !== "deprecated") {
      report(file, "superseded_by is meaningful only with status: deprecated (OKF §5.4)");
    }
    const path = isText(supersededBy) ? targetPath(file, supersededBy) : undefined;
    if (path === undefined || !existsSync(path)) {
      report(
        file,
        `superseded_by does not resolve to a bundle file: ${JSON.stringify(supersededBy)}`,
      );
    }
  }
  if (data["stale_after"] !== undefined) checkInstant(file, data["stale_after"], "stale_after");

  const rule = TYPE_RULES[type] ?? {};
  for (const key of rule.keys ?? []) {
    if (data[key] === undefined) report(file, `type "${type}" requires key "${key}"`);
  }
  for (const heading of rule.headings ?? []) {
    if (!new RegExp(`^#{1,3}\\s+${escapeRegExp(heading)}\\b`, "m").test(doc.body)) {
      report(file, `type "${type}" requires a "${heading}" section`);
    }
  }
}

/** Body links, `resource` and every `sources[].resource` (required by OKF §5.1) must resolve. */
function validateLinks(file: string, doc: Doc): void {
  for (const [, target = ""] of doc.body.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    checkTarget(file, target, "link target");
  }
  const resource = doc.data?.["resource"];
  if (isText(resource)) checkTarget(file, resource, "resource");
  const sources = doc.data?.["sources"];
  if (sources === undefined) return;
  if (!Array.isArray(sources)) {
    report(file, "sources must be a list");
    return;
  }
  for (const [index, source] of (sources as unknown[]).entries()) {
    const target = ((source ?? {}) as Frontmatter)["resource"];
    if (isText(target)) checkTarget(file, target, "resource");
    else report(file, `sources[${String(index)}] has no resource; OKF §5.1 requires one`);
  }
}

/**
 * Only the root index carries frontmatter, declaring the OKF version. A category
 * index previews each direct concept with that concept's own `title` and
 * `description` (OKF §8), so a preview cannot drift from the concept it routes
 * to; the root index is a task router and is exempt.
 */
function validateIndex(file: string, doc: Doc): void {
  if (file === ROOT_INDEX) {
    if (String(doc.data?.["okf_version"]) !== "0.3") {
      report(file, 'bundle-root index.md must declare okf_version: "0.3"');
    }
  } else if (doc.text.startsWith("---\n")) {
    report(file, "only the bundle-root index.md may carry frontmatter");
  }
  const entries = [...doc.text.matchAll(/^\*\s+\[([^\]]*)\]\(([^)]+)\)(.*)$/gm)];
  if (entries.length === 0) report(file, "index.md lists no entries");
  for (const [, label, target = "", rest = ""] of entries) {
    checkTarget(file, target, "index entry");
    const conceptFile = join(dirname(file), target);
    if (
      file === ROOT_INDEX ||
      !/^[^#\s/]+\.md$/.test(target) ||
      target === "index.md" ||
      !existsSync(conceptFile)
    ) {
      continue;
    }
    const concept = readDoc(conceptFile).data;
    const title = concept?.["title"];
    const description = concept?.["description"];
    if (isText(title) && label !== title) {
      report(file, `entry label for ${target} must be its title "${title}"`);
    }
    if (isText(description) && /^\s+-\s+(.*)$/.exec(rest)?.[1]?.trim() !== description) {
      report(file, `entry preview for ${target} must be its description`);
    }
  }
}

/** Every directory with concepts has an index listing each of them. */
function validateIndexFreshness(files: readonly string[]): void {
  for (const directory of new Set(files.map((file) => dirname(file)))) {
    const index = join(directory, "index.md");
    const concepts = files.filter((file) => dirname(file) === directory && file !== index);
    if (!files.includes(index)) {
      if (concepts.length > 0) report(index, "directory has concepts but no index.md");
      continue;
    }
    const text = readFileSync(index, "utf8");
    for (const name of concepts.map((file) => basename(file))) {
      if (!text.includes(name)) report(index, `index does not list ${name}`);
    }
  }
}

const files = readdirSync(BUNDLE_ROOT, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".md"))
  .map((name) => join(BUNDLE_ROOT, name))
  .sort();
for (const file of files) {
  const doc = readDoc(file);
  if (basename(file) === "index.md") {
    validateIndex(file, doc);
  } else {
    validateConcept(file, doc);
    validateLinks(file, doc);
  }
}
validateIndexFreshness(files);

if (violations.length > 0) {
  console.error(`OKF validation FAILED: ${String(violations.length)} violation(s)`);
  for (const violation of violations) console.error(`  ${violation}`);
  process.exitCode = 1;
} else {
  console.log(`OKF validation PASSED: ${String(files.length)} file(s) checked`);
}
