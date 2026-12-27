# Glance 迁出 Vercel：托管容器设计草案

2026-12-27 · 迁移前设计记录，非当前部署状态。实际入口见 [部署适配](../deploy/edge/README.md)。目标是从 Git 发布，日常不登录主机，不把代码、数据或回滚能力绑在某一家平台。

## 一个项目、两个镜像、一个对外入口

```text
浏览器 ── chenmingkai.com / www ── 平台 TLS 与访问控制 ── web:8080（Glance）
                                                       └─ 私网 → query:18083（lifelog-query）
                                                                         └─ 只读 → Neon Postgres
浏览器 ── 仅公开封面 ──→ 对象存储；不经 web 或 query 转发
```

- `web` 保留上游 Glance 和原生 PWA。运行时只给查询地址与专用调用令牌；不给数据库凭据、存储写权限。默认不挂持久盘。
- `query` 用 Node HTTP 服务，增加标准 Dockerfile、`HOST` / `PORT`。本地默认回环，容器私网监听 `0.0.0.0:18083`，不分配域名、不映射宿主端口。保证出站能连接 Neon。内网不能替代令牌和数据库只读权限。
- 首期保留帧格式以复用组件。将 `rawSql` 逐步换成 `queryId + 参数`，例如 `media.recent` + `medium=film`、`limit=72`。从数据仓固定版本打包查询，限定参数、条数、时间范围；全部迁完后关闭自由 SQL 入口。统计与作品列表可共用数据，不按媒介拆 API。
- **公开版默认仅 Home 和文娱。** 不包含健康页面、健康内容路由、静态快照和查询权限。若首发必须显示全部个人数据，先给整站加认证并测试匿名访问内容接口；仅隐藏导航或仅给 `query` 加令牌均不够。私有响应不进入公共缓存。
- 数据采集与写入由独立任务负责，不在网页启动、健康检查或用户访问时触发。先不增加数据库容器、Redis、Grafana、独立反代或自建管理面板。

## 代码边界与发布

继续使用现有独立仓库，`glance-site`（GitHub `Myka2003/glance`）兼作版本组合入口，不额外建部署仓。

```text
glance-site/
  Dockerfile                    # 构建 web，不含凭据
  compose.yaml                  # Coolify / Compose 发布入口，锁定两份镜像摘要
  config/glance.yml             # 原生全局配置与页面引用
  config/pages/                 # home.yml、media.yml、health.yml
  config/assets/                # 主题、图标、交互脚本
  components.lock.yml           # 组件完整提交 SHA 与文件清单
  scripts/                      # 只做构建时同步与校验，不做新的页面语言
lifelog-query/
  Dockerfile + server.js        # 不依赖某厂商函数入口
  lib/                          # 鉴权、参数校验、执行、帧转换
  queries.lock                  # 指向数据仓的只读查询版本
lifelog-db-schema/
  db/schema/、db/queries/       # 结构和业务 SQL 真源
  neon.ts、部署工作流            # 明确校验各自的目标项目，避免误部署
```

Glance 原生支持 `$include` 和 `${ENV_VAR}`。主文件只引用页面，包含文件首行仍是 `- name: ...`。通用组件在独立仓维护；同步脚本按锁定版本生成局部文件供 `$include` 使用，不能直接跟随组件仓 `main`。不在运行时拉 GitHub。

```yaml
# config/glance.yml 节选：公开版
pages:
  - $include: pages/home.yml
  - $include: pages/media.yml
```

`custom-api` 统一使用 `${LIFELOG_QUERY_URL}/api/ds/query`。移除 `dev.sh` 中的生产地址回退和替换逻辑，缺配置就失败。Apps 的 `check-url` 可以走私网，但 `url` 是浏览器链接，应换成公开页面或去掉该监控项。

**发布一次，能退回一对已验证的镜像。** 两个仓库分别通过 CI 构建、测试并推送 OCI 镜像。站点仓用一次发布提交记录已验收的两个镜像 digest，不使用 `latest`。更新镜像指针不触发重复构建，不依赖另一个仓库恰好放在 `../lifelog-query`。生产只跟踪已批准的版本组合。固定 `web` 和 `query` 版本不能替代数据迁移回滚，数据库变更要兼容前一版。

## 相同镜像，不同部署方式

| 平台 | 接入 | `LIFELOG_QUERY_URL` 示例 |
| --- | --- | --- |
| Coolify | 从 Git 导入站点仓，选 Docker Compose，加载 `compose.yaml`，只给 `web` 的内部 8080 绑定域名；探活在镜像或 Compose 定义 | `http://query:18083` |
| Railway 等托管 PaaS | 同项目同环境创建两项服务，部署相同版本的镜像，按平台设置私网地址、凭据和入口。不要假定能直接导入 Compose | `http://query.railway.internal:18083` |
| Cloud Run 多容器 | 一个服务版本，Glance 作入口，查询作为同实例的辅助容器。指定启动顺序与启动探针；两容器同扩缩。按平台要求镜像同步至受支持的仓库 | `http://127.0.0.1:18083` |

运行时 `web` 注入 `PORT=8080`、`LIFELOG_QUERY_URL`、`LIFELOG_QUERY_TOKEN`；`query` 注入 `HOST`、`PORT=18083`、`QUERY_TOKEN`、只读 `DATABASE_URL`。令牌成对配置并单独生成，不沿用 Grafana 的旧值。`/api/health` 只验证进程，发布时再执行受控的数据探针，逐项验 `results.<refId>.status`，避免定时探活反复唤醒数据库。

优先不需要购买或管理主机的托管 PaaS。Coolify Cloud 仅托管面板，仍需自备、维护运行应用的主机。选择前先验证支付、自定义域名、区域、闲置计费和超额行为。数据库在美国东部，选区要测实际查询和用户端首屏，不拿封面桶所在区域推断数据库延迟。

## 从 Vercel 退出需要两次独立切换

**只读核对结果：** 查询连接指向 `aws-us-east-2` 的 Neon 项目，所属组织 `managed_by=console`。`serving.work_cover` 的 1,240/1,240 个 URL 指向 `aws-ap-southeast-1` 另一项目的桶，其组织 `managed_by=vercel`。这个计数来自数据库引用，不等于逐个对象已通过校验。`db/schema/01_asset.sql` 固定了旧桶 URL，数据仓工作流的桶步骤也明确指向旧项目。不要把 CI 的数据库密钥目标当作已核验。

1. **切应用，不动数据。** 先写变更和回退说明。用临时受限入口验证新容器、访问边界、应用资源和只读连接，暂用现有封面。核实 DNS 控制权，验证 HTTPS、PWA 和首屏后切正式域名。旧站目前 402，不能把切回旧站当作可用回退；先保留一个验收通过的可重部署版本或已验证的降级页。
2. **切封面，不搬 PostgreSQL。** 在独立管理的存储中准备目标桶。先清点旧项目的其他资源并归档，按对象键复制、逐对象回读核对 SHA-256，再改数据仓桶目标、视图基址和相关旧 URL 引用。保留 `core.asset` 的对象键。核对缺图、旧域名引用、缓存及页面实际访问；失败切回旧基址，保留旧桶。
3. **最后才考虑解绑。** 确认不依赖旧环境、已验证备份恢复且获单独授权，再处理旧资源。卸载 Vercel-Managed Neon 集成会删除关联 Neon 组织及其中全部项目。移除项目连接不是卸载集成。

## 已验证和未验证

用临时文件将现有三页按 Glance 原生 `$include` 拆开，21 处旧地址改用同一个变量。Nix Glance 0.8.5 `config:validate` 在上表三种地址下均通过；缺失地址时按预期拒绝启动。此测试只验证配置解析，不代表私网、容器、DNS 或计费已上线验证。正式发布须再用目标镜像 `v0.8.8`，检查启动、匿名访问、真实数据、图片、Grid Hero、桌面和 390px 双主题交互及回退。

参考：[Glance 原生配置](https://github.com/glanceapp/glance/blob/v0.8.8/docs/configuration.md) · [Coolify 运维边界](https://coolify.io/docs/core/selfhosted-cloud-comparison) · [Coolify Compose](https://coolify.io/docs/applications/builds/docker-compose) · [Railway 私网](https://docs.railway.com/networking/private-networking) · [Railway Free 限制](https://docs.railway.com/pricing/free-plan) · [Cloud Run 多容器](https://docs.cloud.google.com/run/docs/deploying#sidecars) · [Neon 卸载风险](https://neon.com/docs/guides/vercel-managed-integration#uninstall-the-integration)
