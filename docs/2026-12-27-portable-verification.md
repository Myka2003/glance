# 托管容器首阶段 · 本地验收（2026-12-27）

**状态：本地通过，未发布。** 对应 [设计](2026-12-27-glance-paas-design.md)、[实施计划](superpowers/plans/2026-12-27-portable-containers.md) 和 [启动、部署与回退](HANDOFF-LOCAL-DEV.md)。本次没有变更 GitHub、域名、数据库、封面桶或旧平台。

## 实测

| 范围 | 结果 |
| --- | --- |
| 测试 | 查询服务新增用例先 6 失败后 6 通过；站点先 4 失败后 4 通过；Grid Hero 打包契约 2 通过 |
| 构建 | Rootless Podman 5.8.3 构建两个 Linux amd64 镜像。Glance v0.8.8 `config:validate` 通过，运行 uid 65532；查询 Node 24 运行 uid 1000。公开镜像页面目录仅含 `home.yml`、`media.yml` |
| Compose | Docker Compose 5.2.0，生产配置用合成值 `config --quiet` 通过；分别缺少两个版本摘要、服务令牌或数据库 URL 时均拒绝。用本地镜像名覆盖两条 image，在临时 Podman API 上实际 `up --wait`，均 healthy。web 经 `http://query:18083/api/health` 收到 `ok`，没有宿主端口，web 无数据库变量 |
| 授权 | 清单对账为 22 处文娱 SQL 去重后 18 条、健康 8 条。实际 HTTP：错误令牌 401、未登记 `SELECT 1` 为 403、已登记查询 200。旧匿名开关无效 |
| 真实连接 | 两个容器仅绑定回环，用开发机器的网络代理、临时令牌和现有只读角色联调。首页、Grid Hero 入口、首页与文娱内容均 200；文娱内容 5,784,638 字节，235 个海报格、20 条 Review、0 个 `widget-error`。检查响应未发现测试令牌、回环查询地址或 `rawSql` |
| 私有边界 | 公开镜像 `/健康体育` 和 `/api/pages/健康体育/content/` 均 404。启用本地双端 `local` 模式，用 Nix Glance 0.8.5 与查询镜像复测：健康内容 200，30 个活动格，0 个 `widget-error` |
| Chromium | 原生 `theme` cookie 切换深浅主题。1440px 和 390px 下页面横向溢出均 0px；默认墙可见 24 / 6 格，点游戏列表后均只有第 3 面墙可见。封面请求通过本机 curl 代理读取真实公开对象后送回浏览器，非公网直连测速，也非全部对象验收 |

本地截图保存在 `~/.local/state/glance/2026-12-27-paas/`，文件名为 `{390,1440}-{dark,light}.png`，不进 Git。验收后临时进程、容器和网络已关停或移除。

## 范围与待办

- 容器私网探活与真实数据库联调是两项独立验收。本机命名网络访问不到仅监听宿主回环的代理；未将宿主网络模式写入生产 Compose。目标平台仍需验收到 Neon 的真实出站链路、双主题及授权。
- 两份 Actions 只做了本地 YAML 解析与 shell 语法检查，没有运行 GitHub Actions 或上传 GHCR。发布前须独立审查，核验目标架构、私网隔离、专用只读授权、价格和回退。当前会话无可用子代理，尚无独立 reviewer 签字。
- 当前两份镜像 digest 通过必填部署变量成对输入。生产版本记录须待真实发布后补齐。组件锁定与自动装配、命名查询替换、静态导出修复和性能优化不在本阶段。`Dockerfile.vercel` 和旧导出实验不是新的部署入口。
- Vercel 管理的 Neon 组织仍承载全部既有封面。单独迁桶、归档回读和验证前禁止卸载集成。业务库无需随应用搬迁。
