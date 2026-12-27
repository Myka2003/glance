# Glance 本地开发和首次部署

约定从三个仓库的共同父目录开始，站点克隆为 `glance-site`（`Myka2003/glance`），同级 `lifelog-query` 是查询服务，`glance` 是数据仓（`Myka2003/lifelog-db-schema`）。当前组件的注册、升级和基准测试见 [运行约定](component-runtime.md)，最新验收见 [资源对照](2026-12-27-runtime-results.md)。

## 本地启动

两个终端均用 Bash。在本机密钥管理器中为终端 A 注入只读 `DATABASE_URL` 和专用随机 `QUERY_TOKEN`；终端 B 只注入匹配的 `LIFELOG_QUERY_TOKEN`。不要复用旧 Grafana 令牌，不向网页提供数据库连接。以下以 18085 为例，先确认端口空闲。

```bash
# 终端 A
cd lifelog-query
# 首次安装或锁文件变更后执行 npm ci --ignore-scripts
node --test
node scripts/query-lock.mjs ../glance-site/config/pages --check
HOST=127.0.0.1 PORT=18083 QUERY_PROFILE=public npm start
```

如本机 Node 24 无法直连 Neon，先确认代理可用，在终端 A 启动前导出 `HTTPS_PROXY=http://127.0.0.1:7890`、`HTTP_PROXY` 同值、`NODE_USE_ENV_PROXY=1`、`NO_PROXY=127.0.0.1,localhost`。代理不是生产依赖。

```bash
# 终端 B
cd glance-site
node --test
./dev.sh 18085
```

`dev.sh` 限制站点和查询地址为回环，先检查 `/api/health`，不回退公网。默认从 Nix 缓存寻找二进制，也可指定 `GLANCE_BIN`；若未注入令牌则尝试本地 `~/.config/glance/lifelog-query.token`。`Glance` 镜像在构建时装入 Grid Hero，裸跑 CLI 不会自动下载动画。改环境变量要重启。

**查看本地健康页**：两个终端都停止后，A 改为 `QUERY_PROFILE=local HOST=127.0.0.1 PORT=18083 npm start`，B 改为 `GLANCE_PROFILE=local ./dev.sh 18085`。`config/local.yml` 在预处理时追加健康页；不随公开镜像分发。不要通过公网隧道转发这个入口。`dist-static/` 存在历史健康快照，旧导出实验脚本也不兼容新入口，禁止当成公开制品部署。

## 日常改动

- 主配置只引用页面，`pages/*.yml` 从 `- name:` 开始。`$include` 是文本展开，不能丢掉列表项的 `-`。Glance 动态注入的 widget 脚本不会自动执行；交互走 `document.head` 外部脚本和事件委托。
- 模板不要依赖 `seq`、`splitList`、`append`，不能把 `slice` 当数组构造器。算术二元嵌套。列与 widgets 注意层级、标签成对闭合；`@container` 放在祖先上。设计真源见数据仓 `docs/2026-12-09-glance-ui-design-standard.md`。
- 八个独立组件仓的 `component/` 为发布真源。组件或全局主题修改后按运行约定更新锁和生成快照，先推送依赖版本，再验证上游引用，最后发布站点。业务查询变更先在数据仓审查，再更新站点装配并审核查询清单差异，不能自动放行。两份镜像部署前跑 `node scripts/query-lock.mjs ../glance-site/config/pages --check`（在查询仓执行）。
- 验收不仅看 200：核对 `/api/pages/<slug>/content/` 的 `widget-error`、实际内容条数和图片。桌面与 390px 分别切深浅主题，检查年份、列表跳墙、分页和横向溢出。每次发布另测匿名健康页面和对应内容接口都不可访问。

## 自动交付与回退

两仓 main push 在 `GLANCE_AUTO_DEPLOY=true` 时交付已验证的镜像，PR 仅验证。接收端、暂停、失败恢复和回滚见 [交付约定](../deploy/delivery/README.md)。下列 GHCR 流程是另一种手动交付方式，不要对同一生产服务混用两条部署链。

## 可选的手动 GHCR 发布

1. 先写变更和回退说明，核对生产只读权限与访问范围，再授权推送。只在 `main` 手动运行 `workflow_dispatch` 才会将同一份验证过的镜像推到 GHCR。先确认 GitHub Packages 权限及平台拉取权限，私有包在平台配置只读 registry 凭据。
2. 从每个发布任务摘要的 `@sha256:` 之后取 **64 位十六进制 digest**，不是 Git 提交、镜像本地 ID 或 tag。记录站点与查询的 Git SHA、digest 对和验证结果。没有发布前，生产 `compose.yaml` 故意不能直接启动。当前工作流在 Ubuntu x86-64 构建，ARM 主机需另外验证对应架构。
3. Coolify 从站点 Git 导入 **Docker Compose**，根目录选 `compose.yaml`，只在 `web` 的内部端口 8080 配临时域名和 TLS。设置 `WEB_SHA256`、`QUERY_SHA256`、`QUERY_TOKEN`、`DATABASE_URL`；后两项为机密，不能放进 Git 或构建参数。只用 `docker compose config --quiet` 校验含真实凭据的配置，禁止将完整插值结果写入日志。两个服务都没有宿主机端口；不要给 `query` 分配公网域名。其他平台按设计文档设置私网地址。
4. 先在受限入口实际验收上述页面与访问控制，验证费用和冷启动，再人工切域名。升级时保留上一对已通过验证的 digest；回退同时恢复两项并重新部署。首发没有可用旧站时，先保留已验证的降级页或候选版本；不能把旧站 402 当作回退方案。
5. 迁应用不动已有 PostgreSQL 和封面桶。**不要卸载 Vercel 管理的 Neon 集成**。封面脱离旧组织、逐对象归档及回读校验、切换视图与旧资源清理是独立变更。
