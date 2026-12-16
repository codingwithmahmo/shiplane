# syntax=docker/dockerfile:1

# ---------- Stage 1: install production dependencies ----------
FROM node:22-alpine AS deps
WORKDIR /app
COPY src/package.json src/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# ---------- Stage 2: lint and test (fails the build if tests fail) ----------
FROM node:22-alpine AS test
WORKDIR /app
COPY src/package.json src/package-lock.json ./
RUN npm ci --ignore-scripts
COPY src/ ./
RUN npm run lint && npm test

# ---------- Stage 3: small runtime image ----------
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
# Patch OS packages, add tini as PID 1 so SIGTERM reaches Node (graceful rolling updates),
# and remove npm/yarn, which the runtime never needs (smaller image, fewer CVEs for Trivy).
RUN apk upgrade --no-cache && apk add --no-cache tini \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/corepack
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node src/package.json ./
COPY --chown=node:node src/app ./app
COPY --chown=node:node src/public ./public

# Run as the built-in unprivileged "node" user (uid 1000), never root.
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "app/server.js"]
