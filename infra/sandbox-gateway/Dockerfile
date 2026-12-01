FROM node:24-alpine AS builder
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY apps/sandbox-runner ./apps/sandbox-runner
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @codepath/sandbox-runner build

FROM node:24-alpine
RUN apk add --no-cache docker-cli
WORKDIR /app
COPY --from=builder /app/apps/sandbox-runner/dist ./dist
CMD ["node", "dist/gateway.js"]
