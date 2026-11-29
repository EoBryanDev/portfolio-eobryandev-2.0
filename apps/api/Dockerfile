# syntax=docker/dockerfile:1
# API image (NestJS) - EOB-252, design T9 / D-210-3 / SEC-014. Target: runtime.
# Build context is the REPO ROOT (nodes are arm64; CI builds natively on ubuntu-24.04-arm):
#   docker buildx build --platform linux/arm64 --target runtime -f apps/api/Dockerfile .
# Bases are the same digests as apps/web/Dockerfile. Refresh all together:
#   docker buildx imagetools inspect node:24-bookworm-slim
#   docker buildx imagetools inspect gcr.io/distroless/nodejs24-debian13

ARG NODE_IMAGE=node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
ARG RUNNER_IMAGE=gcr.io/distroless/nodejs24-debian13@sha256:235cae47d37e0ba4ab70a723ed0bfd4f619c04d16d4226371d5d0c71a52f9211

# ---- pruner: minimal monorepo subset for `api` ----
FROM ${NODE_IMAGE} AS pruner
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
COPY . .
# turbo version matches pnpm-lock.yaml
RUN pnpm dlx turbo@2.11.13 prune api --docker

# ---- builder: install, compile, deploy prod-only tree (package managers live only here) ----
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV CI=1
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile
COPY --from=pruner /app/out/full/ .
RUN pnpm turbo run build --filter=api \
  && pnpm --filter api deploy --legacy --prod /out \
  && cp -r apps/api/dist /out/dist \
  && find /out/node_modules \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \
       -o -name '*.md' -o -name '*.markdown' -o -name '*.ts.map' -o -name '.github' \) \
       ! -iname 'LICENSE*' ! -iname 'NOTICE*' -prune -exec rm -rf {} + \
  && find /out/node_modules -type d \( -name test -o -name tests -o -name __tests__ -o -name docs -o -name example -o -name examples \) -prune -exec rm -rf {} + \
  && rm -rf /out/node_modules/.pnpm/@types+* /out/node_modules/.pnpm/undici-types@*

# ---- runtime: distroless, no shell, no npm/corepack/yarn, no dev dependencies ----
FROM ${RUNNER_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3001 \
    HOST=0.0.0.0
COPY --from=builder --chown=1001:1001 /out/node_modules ./node_modules
COPY --from=builder --chown=1001:1001 /out/dist ./dist
COPY --from=builder --chown=1001:1001 /out/package.json ./package.json
USER 1001:1001
EXPOSE 3001
# distroless entrypoint is /nodejs/bin/node. Health is checked by K8s probes (/healthz, /readyz).
# Heap flag mirrors the `start` script; the OTel SDK is started by the --import preload.
CMD ["--max-old-space-size=160", "--import", "./dist/observability/otel.js", "dist/main.js"]
