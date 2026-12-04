# Arena server image. The build context is the repository root:
#   docker build -f apps/arena-server/Dockerfile -t kiro-boss-arena .
# Dockerfile.dockerignore next to this file keeps node_modules, dist and git data out of the context.

FROM node:24-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter "@kiro-boss/arena-server..." --filter "@kiro-boss/showcase..."
RUN pnpm --filter @kiro-boss/showcase build && pnpm --filter @kiro-boss/arena-server build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787 STATIC_DIR=/app/public DATA_DIR=/data
COPY --from=build /repo/apps/arena-server/dist/server.mjs /app/server.mjs
COPY --from=build /repo/apps/showcase/dist /app/public
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/healthz || exit 1
CMD ["node", "server.mjs"]
