FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/schemas/package.json packages/schemas/
COPY packages/guardrails/package.json packages/guardrails/
COPY packages/database/package.json packages/database/
COPY packages/commerce/package.json packages/commerce/
COPY apps/mcp/package.json apps/mcp/

RUN npm install --no-audit --no-fund

COPY packages ./packages
COPY apps/mcp ./apps/mcp

RUN npm run build:packages && npm run build --workspace=@twiggy/mcp

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/mcp ./apps/mcp

EXPOSE 4001
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4001/health || exit 1

CMD ["node", "apps/mcp/dist/server.js"]
