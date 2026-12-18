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
ARG VERSAO_APP=dev
ENV VITE_APP_VERSAO=$VERSAO_APP
RUN bun run --filter @extrato/web build

FROM nginx:1.27-alpine
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
