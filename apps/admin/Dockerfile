FROM node:22.22.0-bookworm-slim AS verify
WORKDIR /app
COPY apps/admin ./apps/admin
RUN node --check apps/admin/public/app.mjs && node --test apps/admin/tests/*.test.mjs
FROM node:22.22.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=verify --chown=node:node /app/apps/admin/server ./apps/admin/server
COPY --from=verify --chown=node:node /app/apps/admin/public ./apps/admin/public
USER node
EXPOSE 8080
CMD ["node","apps/admin/server/index.mjs"]
