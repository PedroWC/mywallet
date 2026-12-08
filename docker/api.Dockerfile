FROM oven/bun:1.4.2
WORKDIR /app
ENV NODE_ENV=production
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile --filter @extrato/api --filter @extrato/shared --production
COPY tsconfig.base.json ./
COPY apps/api apps/api
COPY packages/shared packages/shared
COPY db db
RUN chmod -R a+rX /app
USER bun
EXPOSE 3000
CMD ["bun", "apps/api/src/main.ts"]
