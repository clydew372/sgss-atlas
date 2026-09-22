---
name: design-review
description: Review a decision that is expensive to reverse, against the recorded architecture concepts and the testability provisions. Use before implementing anything that changes an interface, a schema, an ownership model, or a shared-data classification.
---

# Design review

Architecture owns decisions expensive to reverse. Agent given one cites recorded decision rather than re-deciding; none exists → review produces one.

## Is this an architectural decision?

Architectural when change touches:

- Public interface: HTTP surface, function signature, wire shape.
- Database schema, migration, index.
- Ownership, lifetime, data sharing classification (`docs/knowledge/architecture/data-classification.md`).
- Hot path data organization or access pattern.
- Cross-cutting boundary: which layer may call which.
- Third-party dependency hard to remove.

Else tactical: decide inline, in code.

## Procedure

1. **Cite or create.** Search `docs/knowledge/decisions/`, `docs/knowledge/architecture/` first. Re-deriving recorded decision = defect: cite it, or propose superseding decision with reason.
2. **Write decision as ADR-shaped concept** when needed: context, options considered, decision, consequences, status.
3. **Produce ≥2 candidate designs**, each with performance disposition — what it allows, what it forecloses. Add foreclosures to `docs/knowledge/architecture/foreclosure-list.md`.
4. **Apply information budget.** Serving side: promise nothing beyond request — no count, no ordering guarantee, no layout or capacity accessor. Requesting side: caller states intent, permitting cheaper plan. Resolve by placement, not compromise.
5. **Entitle any new public API** with both factors: bottleneck likelihood, judged from stated requirements; blast radius — how many callers, how long surface must live.
6. **State testability provisions.** Controllable input and initial state, observable output and side effects, deterministic where possible, cheap reset, explicit state not hidden flags, named constants and types. Unobservable design = requirement defect, not review nit.
7. **Check transaction boundaries.** Thread-safe interfaces transactional: one call, one valid-to-valid transition. No check-then-act protocol, no inheriting thread safety from base type.
8. **Never retrofit concurrency.** Classify sharing model before interface exists.

## Review checks

Flag: performance claim without metric, baseline, method; predicted gain as fact; hot-path design foreclosing optimization; shared mutable state without recorded classification and ownership; back door to work around restriction; accessor answering broader question than any call site asks; public affordance refused because "callers could implement it themselves" without ten-times-slower test; client depending on behaviour beyond contract — observed ordering, size, internal layout; pointer, reference, or index held across container reallocation.

## Where the artifact lives

`docs/knowledge/architecture/` for design, `docs/knowledge/decisions/` for resolution. Both `draft` until human reviews.
