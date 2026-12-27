# Glance 托管容器首阶段 Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development when available, otherwise superpowers:executing-plans. Sequential writers only; verify each task before continuing.

**Goal:** 在不动生产的前提下，使现有 Glance 和查询服务具备可移植、可复验的独立容器入口。

**Architecture:** [设计与退出边界](../../2026-12-27-glance-paas-design.md)。公开镜像仅 Home + 文娱，私有健康页保留在本地源码。本期维持帧协议与现有 SQL，先用固定查询摘要白名单限制能力，下一阶段再改命名查询。Compose 负责引用已发布镜像，不读取另一个工作区。

**Tech Stack:** Glance v0.8.8、Node 24、Dockerfile、Docker Compose、GHCR、GitHub Actions。

## Global Constraints

- 不推送、不发布、不修改 DNS、数据库、存储、云平台或凭据；不清理旧文件。既有未提交修改独立保留。临时端口只绑回环。不要使用 owner 连接或在日志、构建上下文、浏览器中放密钥。
- 公开查询端不得接收任意 SQL；服务令牌不可沿用旧系统的匿名开关。生产需单独创建最小权限只读角色。生产迁移、封面复制和旧环境清理需要单独的变更与回退说明。

## 1. 数据读取边界 — `lifelog-query`

- [x] `test/*.test.js`：先复现匿名回退、请求空值、未登记查询、超大请求等风险；先跑 `node --test` 确认失败。
- [x] `server.js`、`lib/handler.js`、查询清单：配置 `HOST`、`PORT`，启动检查密钥，限制体积、失败不泄漏，维持 `GET /api/health` 和帧形状。公开仅允许现有文娱请求；健康能力只在受限本地模式显式启用。
- [x] `Dockerfile`、`.dockerignore`：锁文件安装、非 root、进程探活。`node --test` 全绿，镜像不包含密钥或开发文件。

## 2. 原生站点拆分 — `glance-site`

- [x] `tests/*.test.mjs`：断言公开路由边界、地址变量、无旧公网回退和源查询一致性。`node --test` 红绿验证。
- [x] `config/glance.yml` + `config/pages/{home,media,health}.yml`：原生 `$include`，地址与令牌由环境注入，浏览器不显示私网地址。`dev.sh` 只在回环启动，默认公开、显式本地完整模式，检查探活失败即停。
- [x] `Dockerfile` 与 `.dockerignore`：白名单构建上下文，保留 Grid Hero 固定提交。校验 Glance 配置、实际 HTTP 内容和私有路由拒绝；不把旧 `dist-static/` 作为部署产物。

## 3. 可移植发布入口与验收

- [x] 两仓 `.github/workflows/`、站点 `compose.yaml`：测试与显式发布分离，镜像版本组合以 digest 锁定，不给查询端映射主机端口；用合成环境变量执行 `docker compose config --quiet`。本期不实际发布 GHCR，不假造 digest。
- [x] 本地构建和联调；无法跑镜像时区分配置、进程、镜像三层证据。验证公开页内容、健康路由、无凭据泄露和桌面/手机交互，保留未完成项。
- [x] 更新双方 README、`docs/HANDOFF-LOCAL-DEV.md` 与本地验收记录，记录回退方式。复核 `git diff --check` 和未跟踪文件，未获发布授权不得推送。
