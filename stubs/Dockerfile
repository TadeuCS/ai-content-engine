# syntax=docker/dockerfile:1
# Os stubs rodam TypeScript nativo (Node >= 22.18); sem etapa de build.
FROM node:22.22.2-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22.22.2-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node fixtures ./fixtures
USER 1000:1000
EXPOSE 8099
CMD ["node", "src/main.ts"]
