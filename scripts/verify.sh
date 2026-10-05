#!/usr/bin/env bash
set -euo pipefail
export PATH="${HOME}/.cargo/bin:${PATH}"
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$script_dir/.."
step() { printf '\n== %s ==\n' "$1"; }

step "rust: format"
cargo fmt --all -- --check

step "rust: clippy"
cargo clippy --workspace --all-targets --all-features -- -D warnings

step "rust: tests"
cargo test --workspace

step "typescript: format"
bun run format:check

step "typescript: lint"
bun run lint

step "typescript: typecheck"
bun run typecheck

step "typescript: tests"
bun test

step "knowledge bundle"
bun run validate:okf

step "benchmark attestation"
bun run attest:bench

printf '\ngate passed\n'
