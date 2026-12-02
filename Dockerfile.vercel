# Vercel 容器构建入口。
# Glance 官方镜像的 ENTRYPOINT 是 /app/glance --config /app/config/glance.yml，
# 所以只要把仓库里的 config/ 拷到 /app/config 即可，无需改 CMD。

# 首页 Grid Hero 的源码在独立仓库 Myka2003/grid-hero。
# 构建时按固定提交取一次，这个仓库里不存副本，改画面只需要去那个仓库改 scene.json。
FROM alpine:3.20 AS grid-hero
ARG GRID_HERO_REF=8a5d83afae63ffa09fb2ddd73b99018f9f5d1b4d
RUN apk add --no-cache curl ca-certificates \
 && mkdir -p /src \
 && curl -fsSL "https://codeload.github.com/Myka2003/grid-hero/tar.gz/${GRID_HERO_REF}" \
    | tar -xz -C /src --strip-components=1

FROM glanceapp/glance:v0.8.8

COPY ./config /app/config

# 保持独立仓库的相对路径：index.html 引用 ./src/，模块再取 ../scene.json。
COPY --from=grid-hero /src/index.html /src/scene.json /app/config/assets/grid/
COPY --from=grid-hero /src/src /app/config/assets/grid/src
