# One container serves the API and the built browser app, as the proposal
# planned. Build: `podman build -t sgss-atlas .` (or `docker build`). Run it
# with DATABASE_URL pointing at PostgreSQL; see docs/deployment.md.

# Browser app: type-check and build `dist/` with the pinned Bun version.
FROM docker.io/oven/bun:1.4.2 AS web
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig.json vite.config.ts index.html eslint.config.js ./
COPY src src
COPY scripts scripts
COPY public public
RUN bun run build

# Server: build the release binaries. The whole context is copied so that
# `.git`, when the host's build context has it, lets `/api/version` report the
# commit; without it the build reports "unknown" (R-01) instead of failing.
FROM docker.io/library/rust:1-bookworm AS server
WORKDIR /app
COPY rust-toolchain.toml ./
RUN rustup toolchain install
COPY . .
RUN cargo build --release --locked -p sgss-api --bins

FROM docker.io/library/debian:bookworm-slim
RUN useradd --system --home-dir /app atlas
WORKDIR /app
COPY --from=server /app/target/release/sgss-api /app/target/release/sgss-import /usr/local/bin/
COPY --from=web /app/dist dist
USER atlas
ENV SGSS_BIND=0.0.0.0:8080 \
    SGSS_STATIC_DIR=/app/dist \
    RUST_LOG=info
EXPOSE 8080
CMD ["sgss-api"]
