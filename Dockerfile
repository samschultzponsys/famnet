# Pages are built once. The server itself runs its TypeScript directly, so it needs no build.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY vite.config.ts tsconfig.json CHANGELOG.md ./
COPY shared shared
COPY server server
COPY web web
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

# Kiwix reads the Library's books. The program Kiwix publishes, unchanged, checked against a fixed checksum. Source: docker/licenses/README.md
FROM alpine:3.22 AS kiwix
ENV F=kiwix-tools_linux-x86_64-musl-3.8.2 SUM=6a09e5e054b606f03d1705cfca4ddab90cb2417c9effeb8382acb6066843e1fa
RUN for m in download.kiwix.org ftp.fau.de/kiwix; do wget -q -O /k.tgz "https://$m/release/kiwix-tools/$F.tar.gz" && echo "$SUM  /k.tgz" | sha256sum -c && break; done; \
    echo "$SUM  /k.tgz" | sha256sum -c && mkdir /k && tar -xzf /k.tgz -C /k --strip-components=1

FROM alpine:3.22
RUN apk add --no-cache libstdc++ su-exec
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=kiwix /k/kiwix-serve /k/kiwix-manage /usr/local/bin/
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY package.json CHANGELOG.md LICENSE NOTICE THIRD-PARTY.md ./
COPY shared shared
COPY server server
COPY content content
COPY docker/licenses licenses
# Checksums of the laptop packages. Only the release workflow makes this file, so it may be missing.
COPY package.json app-files.jso[n] ./
COPY docker/entrypoint.sh /entrypoint.sh
ENV NODE_ENV=production DATA_DIR=/data PORT=8080 NODE_NO_WARNINGS=1
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
ENTRYPOINT ["/entrypoint.sh"]
