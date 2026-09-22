---
description: OKF governs knowledge only; harness artifacts keep their own formats.
globs: ["AGENTS.md", ".omp/**", "docs/knowledge/**"]
condition:
  - "(?m)^---\\s*$"
scope: ["tool:write(AGENTS.md)", "tool:write(.omp/**)", "tool:edit(AGENTS.md)", "tool:edit(.omp/**)"]
---

# The format boundary

Two formats live side by side and must never be mixed.

**OKF governs knowledge.** Anything under `docs/knowledge/` is a concept: YAML
frontmatter with a `type`, then a markdown body. The vocabulary is closed and
checked by `scripts/okf-validate.ts`.

**Harness schemas govern harness artifacts.** These keep their own formats and
never receive OKF frontmatter:

| Artifact | Its own format |
| --- | --- |
| `AGENTS.md` | plain markdown, injected verbatim |
| `.omp/skills/*/SKILL.md` | `name` + `description` frontmatter |
| `.omp/agents/*.md` | `name`, `description`, `tools`, `model`, `spawns`, `output` |
| `.omp/rules/*.md` | `description`, `globs`, `condition`, `astCondition`, `scope` |
| `.omp/hooks/**` | TypeScript modules |
| `.omp/commands/*.md` | command frontmatter |
| `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md` | plain markdown |

Overloading a harness artifact with `type:` breaks its loader silently — the
artifact stops loading and nothing reports why. Overloading a concept with
harness keys makes it invisible to the validator.

# Linking across the boundary

A concept points at a harness artifact with `resource:` or a markdown link; the
harness artifact points at the bundle with a relative path in prose. Neither
copies the other's content.

# Enforcement

`.omp/hooks/pre/artifact-boundary.ts` blocks the write at the point of the edit,
and `scripts/okf-validate.ts` fails the gate when a concept's frontmatter is
missing or a reserved file carries it.
