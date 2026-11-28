# syntax=docker/dockerfile:1
# Web image (Next.js standalone) - EOB-242, design D3 / D-210-3 / SEC-014.
# Build context is the REPO ROOT (nodes are arm64; CI builds natively on ubuntu-24.04-arm):
#   docker buildx build --platform linux/arm64 -f apps/web/Dockerfile .
# Bases are pinned by multi-arch index digest. Refresh both digests together:
#   docker buildx imagetools inspect node:24-bookworm-slim
#   docker buildx imagetools inspect gcr.io/distroless/nodejs24-debian12

ARG NODE_IMAGE=node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530
ARG RUNNER_IMAGE=gcr.io/distroless/nodejs24-debian12@sha256:61f4f4341db81820c24ce771b83d202eb6452076f58628cd536cc7d94a10978b

# ---- pruner: minimal monorepo subset for `web` ----
FROM ${NODE_IMAGE} AS pruner
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
COPY . .
# turbo version matches pnpm-lock.yaml
RUN pnpm dlx turbo@2.11.13 prune web --docker

# ---- builder: install + build (package managers live only here) ----
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 CI=1
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
COPY --from=pruner /app/out/json/ .
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN pnpm install --frozen-lockfile
COPY --from=pruner /app/out/full/ .
RUN pnpm turbo run build --filter=web \
  && mkdir -p apps/web/public /empty-cache \
  && chown 1001:1001 /empty-cache

# ---- runner: distroless, no shell, no npm/corepack/yarn ----
FROM ${RUNNER_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=builder --chown=1001:1001 /app/apps/web/.next/standalone ./
COPY --from=builder --chown=1001:1001 /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=1001:1001 /app/apps/web/public ./apps/web/public
# empty, writable by 1001 (runner has no shell to mkdir); emptyDir is mounted over it in K8s
COPY --from=builder --chown=1001:1001 /empty-cache ./apps/web/.next/cache
USER 1001:1001
EXPOSE 3000
# distroless entrypoint is /nodejs/bin/node
CMD ["apps/web/server.js"]
