#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

if ! command -v tailscale >/dev/null 2>&1; then
  printf "tailscale is required to find this machine's tailnet address\n" >&2
  exit 1
fi

mapfile -t tailscale_ips < <(tailscale ip -4)
if ((${#tailscale_ips[@]} == 0)) || [[ -z "${tailscale_ips[0]}" ]]; then
  printf 'No Tailscale IPv4 address found; connect this machine to Tailscale first\n' >&2
  exit 1
fi

tailscale_ip="${tailscale_ips[0]}"
export SGSS_BIND="${SGSS_BIND:-${tailscale_ip}:8080}"
export DATABASE_URL="${DATABASE_URL:-postgresql://${USER}@localhost/sgss_atlas?host=/var/run/postgresql}"

printf 'Building browser assets...\n'
bun run build

printf 'Starting SGSS Atlas at http://%s/ (Ctrl-C to stop)\n' "$SGSS_BIND"
exec cargo run -p sgss-api --bin sgss-api
