FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/schemas/package.json packages/schemas/
COPY packages/guardrails/package.json packages/guardrails/
COPY packages/database/package.json packages/database/
COPY packages/commerce/package.json packages/commerce/
COPY apps/mcp/package.json apps/mcp/
COPY apps/genie-agent/package.json apps/genie-agent/
COPY apps/api/package.json apps/api/

RUN npm install --no-audit --no-fund

COPY packages ./packages
COPY apps/mcp ./apps/mcp
COPY apps/genie-agent ./apps/genie-agent
COPY apps/api ./apps/api
COPY data ./data
COPY scripts ./scripts

RUN npm run build:packages \
  && npm run build --workspace=@twiggy/mcp \
  && npm run build --workspace=@twiggy/genie-agent \
  && npm run build --workspace=@twiggy/api

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/mcp ./apps/mcp
COPY --from=builder /app/apps/genie-agent ./apps/genie-agent
COPY --from=builder /app/apps/api ./apps/api
COPY --from=builder /app/data ./data
COPY --from=builder /app/scripts ./scripts

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1

CMD ["node", "apps/api/dist/server.js"]
