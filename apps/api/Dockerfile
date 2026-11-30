# Stridewise: API + static web build in one image.
# Build from the repo root:  docker build -f apps/api/Dockerfile -t stridewise .
# Run:  docker run -p 8787:8787 --env-file .env -v stridewise-data:/app/apps/api/data stridewise
# node:sqlite needs Node 22.16+; Node 24 is used here.
FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/biomech/package.json packages/biomech/
COPY packages/shared/package.json packages/shared/
COPY scripts scripts
RUN pnpm install --frozen-lockfile
COPY . .
# pose models are not in git; fetch them into the web build (Apache-2.0, see LICENSES.md)
RUN node scripts/fetch-models.mjs lite full && pnpm --filter @stridewise/web build

FROM node:24-slim
WORKDIR /app
RUN corepack enable
COPY --from=build /app /app
ENV NODE_ENV=production \
    PORT=8787 \
    WEB_DIST=../web/dist \
    DATABASE_URL=file:./data/app.db
VOLUME ["/app/apps/api/data"]
EXPOSE 8787
WORKDIR /app/apps/api
# seed is idempotent; it is skipped quietly when ADMIN_* are not set and an admin already exists.
# The server applies pending migrations on start.
CMD ["sh", "-c", "node --import tsx src/seed.ts || true; exec node --import tsx src/server.ts"]
