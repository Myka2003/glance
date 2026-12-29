# Only fetch the pinned Grid Hero source during the build.
FROM docker.io/library/alpine:3.23 AS grid-hero
ARG GRID_HERO_REF=e2cb3568384bc29fabeb22672ac7b5a5ab1b02a1
ARG GRID_HERO_ARCHIVES=https://codeload.github.com/Myka2003/grid-hero/tar.gz
RUN apk add --no-cache curl ca-certificates \
 && mkdir -p /src \
 && curl -fsSL --retry 2 "${GRID_HERO_ARCHIVES}/${GRID_HERO_REF}" -o /tmp/grid.tar.gz \
 && tar -xzf /tmp/grid.tar.gz -C /src --strip-components=1

FROM docker.io/glanceapp/glance:v0.8.8@sha256:4a56c333a0fb0431264bbf1c2e7f2c627fe18ae52c31e1d02c34daab2d800984
ENV PORT=8080 GLANCE_HOST=0.0.0.0 GLANCE_ASSETS_PATH=/app/config/assets GLANCE_STYLE=app GOMEMLIMIT=192MiB GOMAXPROCS=1
COPY config/glance.yml /app/config/glance.yml
COPY config/pages/home.yml config/pages/media.yml config/pages/health.yml config/pages/engineering.yml /app/config/pages/
COPY config/components/public/ /app/config/components/public/
COPY config/assets/visuals/runtime.mjs /app/config/assets/visuals/
COPY config/assets/visuals/public/ /app/config/assets/visuals/public/
COPY config/assets/app.css config/assets/pw-jump.js config/assets/engineering.js config/assets/favicon.svg config/assets/app-icon.png /app/config/assets/
COPY --from=grid-hero /src/index.html /src/scene.json /app/config/assets/grid/
COPY --from=grid-hero /src/src /app/config/assets/grid/src
COPY --from=grid-hero /src/presets /app/config/assets/grid/presets
COPY --from=grid-hero /src/images /app/config/assets/grid/images
USER 65532:65532
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=3s --start-period=10s --retries=3 CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/api/healthz" || exit 1
