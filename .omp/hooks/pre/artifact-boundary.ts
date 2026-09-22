/**
 * Blocks the two format-boundary mistakes at the point of the edit.
 *
 * OKF governs knowledge; harness schemas govern harness artifacts. Mixing them
 * breaks a loader silently, so the check runs before the write lands rather
 * than at review.
 *
 * The hook declares its own minimal API surface instead of importing the
 * harness types, so it stays inside this project's TypeScript project and is
 * type-checked with everything else.
 */

/** The subset of the tool-call event this hook reads. */
interface ToolCallEvent {
  readonly toolName: string;
  readonly input: Readonly<Record<string, unknown>>;
}

/** The subset of the hook API this hook uses. */
interface HookApi {
  on(
    event: "tool_call",
    handler: (event: ToolCallEvent) => { block: boolean; reason: string } | undefined,
  ): void;
}

/** Harness artifacts that carry their own frontmatter format. */
const HARNESS_ARTIFACTS = /(?:^|\/)(?:AGENTS|README|CHANGELOG|CONTRIBUTING)\.md$/;

/** Harness artifact directories that carry their own frontmatter format. */
const HARNESS_DIRECTORIES = /(?:^|\/)\.omp\//;

/** Bundle concepts, which are the only files allowed OKF frontmatter. */
const CONCEPT = /(?:^|\/)docs\/knowledge\/.*\.md$/;

/** Reserved bundle files, which carry no concept frontmatter. */
const RESERVED_BUNDLE_FILE = /(?:^|\/)docs\/knowledge\/(?:[^/]+\/)*(?:index|log)\.md$/;

/** Read the file path a write or edit is aimed at. */
function targetPath(input: Readonly<Record<string, unknown>>): string | undefined {
  const path = input["path"] ?? input["file_path"];
  return typeof path === "string" ? path : undefined;
}

/** Read the text a write or edit would introduce. */
function incomingText(input: Readonly<Record<string, unknown>>): string {
  const parts = [input["content"], input["new_string"], input["newText"]];
  return parts.filter((part): part is string => typeof part === "string").join("\n");
}

/** True when the text opens with a YAML frontmatter block. */
function hasFrontmatter(text: string): boolean {
  return text.startsWith("---\n") || text.startsWith("---\r\n");
}

/** Report why the write must be blocked, or undefined to allow it. */
function violation(path: string, text: string): string | undefined {
  const opensWithFrontmatter = hasFrontmatter(text);

  if ((HARNESS_ARTIFACTS.test(path) || HARNESS_DIRECTORIES.test(path)) && opensWithFrontmatter) {
    return (
      `${path} is a harness artifact and keeps its own format. ` +
      "Do not add YAML frontmatter to it; put the knowledge in docs/knowledge/ and link it instead."
    );
  }

  if (
    RESERVED_BUNDLE_FILE.test(path) &&
    opensWithFrontmatter &&
    !path.endsWith("knowledge/index.md")
  ) {
    return (
      `${path} is a reserved bundle file (index.md or log.md) and must not carry concept frontmatter. ` +
      "Only the bundle-root index.md may declare okf_version."
    );
  }

  if (CONCEPT.test(path) && !RESERVED_BUNDLE_FILE.test(path) && opensWithFrontmatter) {
    if (!/^type:\s*\S/m.test(text)) {
      return `${path} is an OKF concept but its frontmatter has no type. Add one before writing.`;
    }
  }

  return undefined;
}

export default function hook(pi: HookApi): void {
  pi.on("tool_call", (event) => {
    if (event.toolName !== "write" && event.toolName !== "edit") {
      return undefined;
    }

    const path = targetPath(event.input);
    if (path === undefined) {
      return undefined;
    }

    const reason = violation(path, incomingText(event.input));
    return reason === undefined ? undefined : { block: true, reason };
  });
}
