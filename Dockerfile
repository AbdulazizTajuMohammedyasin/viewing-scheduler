# Next.js app image, built by `docker compose up` (service `app`).
#
# Contains no keys or URLs of any stack: the public Supabase settings are read
# when the container starts (docker/app/start.sh) and handed to the browser at
# request time, so the same image works for every clone.

FROM node:24.23.0-alpine3.25 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24.23.0-alpine3.25 AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# public/ holds static files; it is not in Git while it is empty.
RUN mkdir -p public && npm run build

FROM node:24.23.0-alpine3.25 AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# The server only needs write access to .next (its cache); the rest stays read-only.
RUN mkdir .next && chown node:node .next
COPY --from=build /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY docker/app/start.sh /usr/local/bin/start-app
USER node
EXPOSE 3000
CMD ["/bin/sh", "/usr/local/bin/start-app"]
