# Vercel 容器构建入口。
# Glance 官方镜像的 ENTRYPOINT 是 /app/glance --config /app/config/glance.yml，
# 所以只要把仓库里的 config/ 拷到 /app/config 即可，无需改 CMD。
FROM glanceapp/glance:v0.8.8

COPY ./config /app/config
