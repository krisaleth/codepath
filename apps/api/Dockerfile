FROM node:24-alpine AS builder

WORKDIR /app

# Enable corepack for pnpm
RUN corepack enable

# Copy workspace definition files
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY apps/sandbox-runner ./apps/sandbox-runner
COPY apps/api ./apps/api

# Install dependencies and build
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @codepath/sandbox-runner run build
RUN pnpm --filter api run build

FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production API_BIND_HOST=0.0.0.0
RUN apk add --no-cache ffmpeg
RUN corepack enable

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY apps/sandbox-runner/package.json ./apps/sandbox-runner/package.json
COPY apps/api/package.json ./apps/api/package.json

RUN pnpm install --prod --frozen-lockfile
COPY --from=builder /app/apps/sandbox-runner/dist ./apps/sandbox-runner/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist

WORKDIR /app/apps/api

EXPOSE 3000

USER node
CMD ["node", "dist/index.js"]
