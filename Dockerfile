# Stage 1: Install all dependencies
FROM node:22-slim AS deps

RUN corepack enable && corepack prepare pnpm@10.32.1 --activate

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY client/package.json client/
COPY server/package.json server/

RUN pnpm install --frozen-lockfile

# Stage 2: Build client + server
FROM deps AS build

COPY client/ client/
COPY server/ server/
COPY docker-entrypoint.sh /app/docker-entrypoint.sh

RUN pnpm --filter client build
RUN pnpm --filter server build

# Stage 3: Production image
FROM node:22-slim AS production

RUN corepack enable && corepack prepare pnpm@10.32.1 --activate

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY server/package.json server/

RUN pnpm install --frozen-lockfile --prod --filter server

# Copy built assets
COPY --from=build /app/client/dist client/dist
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/drizzle server/drizzle
COPY --from=build /app/server/committee server/committee

WORKDIR /app/server

ENV NODE_ENV=production HOST=0.0.0.0

COPY --from=build /app/docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh

EXPOSE 3001

CMD ["/app/docker-entrypoint.sh"]
