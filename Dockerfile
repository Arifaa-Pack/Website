# syntax=docker/dockerfile:1
# Arifa Pack website (Next.js, `next start`) for the self-hosted version (Kairox backend
# infra/server/stacks/compose.web.yml).   docker build -t website:dev .
# NEXT_PUBLIC_* values are written into the browser code when Next.js builds, so they are build arguments (one image
# per environment). The server-only values (ARIFA_CONTENT_URL, KX_REVALIDATE_SECRET) are read when the site runs and
# come from compose. Pages are built with the site's own text and refreshed from the CMS within a minute of start.

ARG NODE_IMAGE=node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_ARIFA_API_URL=""
ARG NEXT_PUBLIC_MEDIA_URL=""
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
ARG NEXT_PUBLIC_WHATSAPP_NUMBER=""
ENV NEXT_PUBLIC_ARIFA_API_URL=${NEXT_PUBLIC_ARIFA_API_URL} \
    NEXT_PUBLIC_MEDIA_URL=${NEXT_PUBLIC_MEDIA_URL} \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY=${NEXT_PUBLIC_TURNSTILE_SITE_KEY} \
    NEXT_PUBLIC_WHATSAPP_NUMBER=${NEXT_PUBLIC_WHATSAPP_NUMBER}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# build, then keep only the packages `next start` needs and drop the build cache
RUN npm run build \
 && npm prune --omit=dev --no-audit --no-fund \
 && rm -rf .next/cache

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
# next.config.ts reads NEXT_PUBLIC_MEDIA_URL again when the site starts (the image hosts next/image may resize)
ARG NEXT_PUBLIC_MEDIA_URL=""
ENV NEXT_PUBLIC_MEDIA_URL=${NEXT_PUBLIC_MEDIA_URL}
# what `next start` reads: the packages, next.config.ts (and src/data/catalogue.json it imports), public/ and the build
COPY --from=build /app/package.json /app/next.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/src ./src
COPY --from=build /app/public ./public
# numeric user (hadolint DL3066); it owns only .next, so it can write the page cache (60 s CMS refresh)
COPY --from=build --chown=10003:10003 /app/.next ./.next
USER 10003:10003
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"]
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
