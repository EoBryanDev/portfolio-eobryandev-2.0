#!/usr/bin/env bash
# Prints the app-repo commit currently deployed in production (EOB-330, ADR 0014 pt 8).
# Source: latest infra bump commit "chore: portfolio-web <sha>" on the public infra repo
# (no token). Fallback: merge-base of HEAD with origin/main, with a warning on stderr.
# Stdout: "<sha> <source>" where source is "infra-bump" or "merge-base". Read-only.
set -euo pipefail

INFRA_REPO="${INFRA_REPO:-eobryandev/oci-infra}"
INFRA_PATH="${INFRA_PATH:-k8s/apps/apps/portfolio/kustomization.yaml}"
API="${GITHUB_API_URL:-https://api.github.com}"

sha=""
msgs=$(curl --fail --silent --show-error --location --max-time 20 \
  --header "Accept: application/vnd.github+json" \
  "${API}/repos/${INFRA_REPO}/commits?path=${INFRA_PATH}&per_page=30" 2>/dev/null \
  | sed -n 's/^[[:space:]]*"message":[[:space:]]*"\(chore: portfolio-web [0-9a-f]\{7,40\}\)\(\\n.*\)\{0,1\}",\{0,1\}$/\1/p') || msgs=""
if [ -n "$msgs" ]; then
  sha=$(printf '%s\n' "$msgs" | head -n1 | sed 's/^chore: portfolio-web //')
fi

# The commit must exist in this repository's history to be checked out.
if [ -n "$sha" ] && git cat-file -e "${sha}^{commit}" 2>/dev/null; then
  git rev-parse "${sha}^{commit}" | tr -d '\n'; echo " infra-bump"
  exit 0
fi

[ -n "$sha" ] && echo "::warning::Production commit ${sha} not found in this checkout" >&2
echo "::warning::Could not resolve the production web commit; falling back to merge-base with origin/main" >&2
base=$(git merge-base HEAD origin/main) || { echo "::error::no merge-base with origin/main" >&2; exit 1; }
echo "${base} merge-base"
