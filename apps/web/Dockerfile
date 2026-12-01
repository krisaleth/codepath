FROM node:24-alpine AS builder

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY apps/sandbox-runner ./apps/sandbox-runner
COPY apps/web ./apps/web

RUN pnpm install --frozen-lockfile
RUN NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter web run build

FROM nginx:alpine AS runner

COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 5173

CMD ["nginx", "-g", "daemon off;"]
