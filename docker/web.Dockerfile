FROM oven/bun:1.4.2 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps/web apps/web
COPY packages/shared packages/shared
RUN bun run --filter @extrato/web build

FROM nginx:1.27-alpine
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
# PORT: o Railway injeta a porta. API_UPSTREAM: o nome da API na rede do host.
# O resolver vem de NGINX_LOCAL_RESOLVERS, que a imagem oficial lê do /etc/resolv.conf
# (127.0.0.11 no Compose; endereço IPv6 entre colchetes na rede privada do Railway).
ENV PORT=80 \
    API_UPSTREAM=http://api:3000 \
    NGINX_PROXY_CONFIAVEL=127.0.0.1 \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
