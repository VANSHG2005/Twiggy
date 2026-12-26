FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY apps/web/package.json apps/web/
RUN npm install --no-audit --no-fund --workspace=@twiggy/web

COPY apps/web ./apps/web
RUN npm run build --workspace=@twiggy/web

FROM nginx:1.27-alpine AS runner
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/ || exit 1
