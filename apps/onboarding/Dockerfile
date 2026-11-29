# syntax=docker/dockerfile:1
FROM node:22.22.0-bookworm-slim AS verify
WORKDIR /app
COPY apps/onboarding ./apps/onboarding
RUN node --test apps/onboarding/tests/*.test.mjs
FROM node:22.22.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=verify --chown=node:node /app/apps/onboarding/server ./apps/onboarding/server
COPY --from=verify --chown=node:node /app/apps/onboarding/public ./apps/onboarding/public
USER node
EXPOSE 8080
CMD ["node","apps/onboarding/server/index.mjs"]
