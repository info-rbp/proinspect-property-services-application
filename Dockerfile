# syntax=docker/dockerfile:1
FROM node:22.22.0-bookworm-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.17.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/marketing/package.json apps/marketing/package.json
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm typecheck && pnpm test && pnpm build
FROM node:22.22.0-bookworm-slim AS production-deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.17.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/marketing/package.json apps/marketing/package.json
RUN pnpm install --prod --frozen-lockfile
FROM node:22.22.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/marketing/package.json ./apps/marketing/package.json
COPY --from=build --chown=node:node /app/apps/marketing/build ./apps/marketing/build
COPY --from=build --chown=node:node /app/apps/marketing/server ./apps/marketing/server
USER node
EXPOSE 8080
CMD ["node","apps/marketing/server/index.mjs"]
