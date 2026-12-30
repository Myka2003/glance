# Glance · 个人主页

`chenmingkai.com` 的站点装配仓。用上游 Glance 渲染页面，用 `lifelog-query` 读取 Neon。站点只保存配置、资源和临时缓存，不存业务数据，不需要 Grafana。

- [组件开发与运行约定](docs/component-runtime.md) · [资源实测](docs/2026-12-27-runtime-results.md) · [本地开发、部署与回退](docs/HANDOFF-LOCAL-DEV.md)
- [设计与退出边界](docs/2026-12-27-glance-paas-design.md) · [部署适配与 HTTPS 入口](deploy/edge/README.md)
- [数据模型](https://github.com/Myka2003/lifelog-db-schema/blob/main/docs/2026-12-02-lifelog-data-model.md) · [Glance UI 标准](https://github.com/Myka2003/lifelog-db-schema/blob/main/docs/2026-12-09-glance-ui-design-standard.md)

## 页面

| 页面 | 总览 | 精选 | 记录库 |
| --- | --- | --- | --- |
| Home | Grid Hero | 三个领域入口 | 时钟、深圳天气、Apps |
| 文娱 | 热力图 | 最近评价、我的列表 | 四媒介，作品与经历，豆列按名次过滤 |
| 健康体育 | 运动热力 | 训练、睡眠 | 一场一卡，按需看运动签名和抽样曲线 |
| 工程 | 个人活动与年度统计 | 最近创建、仓库主语言 | 已核定的项目与公开仓库、多对多关联 |

单列纵向 Section；Standard 1200px，库 1440px，长文 760px。URL 使用 ?library=1 和 ?item=<公开 UUID>，可组合筛选、页码和详情。浏览器返回保留上下文，移动端详情为全屏。见[设计规范](https://github.com/Myka2003/lifelog-db-schema/blob/main/docs/superpowers/specs/2026-12-30-archive-design.md)。

本地联调：用公开 reader 和已验证的同源图片映射运行查询服务，PUBLIC_PRELOAD_FILE 指向查询仓 scripts/legacy-media.json。运行 ./dev.sh 18080 后，再运行 PREVIEW_PORT=18081 WEB_PORT=18080 QUERY_PORT=18083 node scripts/preview-router.mjs，浏览 http://127.0.0.1:18081/。封面目录和 Grid Hero 另按部署约定装配。

## 记录库内页

文娱 → 我的列表 → 全部列表（?library=1&view=lists）。目录取同一公开 index 的 groups，首页预览数量不限制目录。支持搜列表/作品、按媒介与作品数筛选排序，单个列表为 ?library=1&list=<公开 UUID>。仅展示有公开作品的正式列表；不假定上游账户所有收藏都已同步。

启用 explore: enabled 时，库内可切换 view=timeline / calendar / stats。七个可移植组件（sparkline、comparison、progress、histogram、treemap、timeline、calendar）在访问时加载，不增加首页查询或传出原始数据。按可用日期统计：每次消费、每场运动、公开仓库创建。月度对比为截至最新记录所在月的已收录数量，不等于完整日历月；点位缺失不表示没有运动或心率。

## 独立统计组件

三个领域复用同一个纯热图。摘要从归档 preview 的等长列数组装配，与日历的年选择无关。文娱以经历计数（仅收藏不计，二刷两次），运动按场，工程一座已上架的公开仓库只计一个主语言，未标注也计入分母。对账见数据仓 db/queries/archive-insights.sql。无新增数据库请求。

- [Metric](https://github.com/Myka2003/glance-metric)：单个数字或一排指标，metrics 为标签/数值/单位/链接。
- [Distribution](https://github.com/Myka2003/glance-distribution)：分段条或环形图，distribution 为类别/权重/链接/色号。完整分母不截前五项。
- [Ranking](https://github.com/Myka2003/glance-ranking)：有序列表，ranking 为名称/值/说明/链接。

各组件只接受当前页面查询串链接。放在 data-collection-scope 内的 data-collection-links 区域时，与同一集合共享浏览历史；筛选和详情可深链，独立装配则使用普通链接。旧版工程摘要由旧镜像继续使用；新版本设置 collectionPath: wall。

## 改动入口

| 改什么 | 仓库或文件 |
| --- | --- |
| 页面布局、查询装配、模板实例 | [config/glance.yml](config/glance.yml) |
| 公共主题、按需渲染与跨组件跳转 | [site.css](styles/site.css)、[runtime.mjs](config/assets/visuals/runtime.mjs)、[Collection](https://github.com/Myka2003/glance-collection) |
| Schema、业务 SQL、附件关系、桶定义 | [lifelog-db-schema](https://github.com/Myka2003/lifelog-db-schema) 的 `db/schema/`、`db/queries/`、`neon.ts` |
| 请求鉴权、只读查询、列式响应 | [lifelog-query](https://github.com/Myka2003/lifelog-query) |
| 首页动画、场景和预设 | [grid-hero](https://github.com/Myka2003/grid-hero) |
| 作品展示 | [glance-list-strip](https://github.com/Myka2003/glance-list-strip)、[glance-poster-wall](https://github.com/Myka2003/glance-poster-wall)、[glance-rating-card](https://github.com/Myka2003/glance-rating-card) |
| 通用图表 | [glance-heatmap](https://github.com/Myka2003/glance-heatmap)、[glance-line](https://github.com/Myka2003/glance-line)、[glance-stackbar](https://github.com/Myka2003/glance-stackbar) |
| 活动详情与矢量轨迹 | [glance-activity-detail](https://github.com/Myka2003/glance-activity-detail)、[track-vector](https://github.com/Myka2003/track-vector) |

组件仓维护模板、CSS、字段契约和中性示例。业务查询在数据仓维护，部署时将查询与模板装配到本仓。八个数据组件由 `components.json` 声明公开范围，`components.lock.json` 记录 Git 版本和内容摘要。用 `node scripts/components.mjs --pin <组件名>` 更新已审核的本地提交，`--check` 离线验收，`--verify-upstream` 核对发布源。勿手改生成快照和打包 CSS。Grid Hero 仍用镜像中的固定提交。 同一类作品共用一套组件，不按媒介分叉；跨仓改动依次核对查询列序、组件模板、站点装配。

## 自动交付

本站与 `lifelog-query` 的 main push 由 GitHub Actions 测试并构建。本机部署适配启用后，交付同一份受测镜像，经隔离验收后更新 Coolify；PR 不发布。组件和 Grid Hero 按显式版本锁升级，不自动跟随依赖仓的 main。详见 [自动交付、暂停与回退](deploy/delivery/README.md)。

## 运行约定

- 以 [Dockerfile](Dockerfile) 构建公开版，[compose.yaml](compose.yaml) 按 digest 引用两份独立镜像。不要使用旧的 `Dockerfile.vercel`。构建上下文为仓库根目录，按 `GRID_HERO_REF` 下载固定版本，最终镜像基于 `glanceapp/glance:v0.8.8`。沿用官方入口，配置位于 `/app/config/glance.yml`，资源位于 `/app/config/assets`。
- 仅给 `web:8080` 绑定域名，反代正确传递转发头。`query:18083` 只走内部网络。容器由 `LIFELOG_QUERY_URL` 和 `LIFELOG_QUERY_TOKEN` 选择查询端和令牌，缺变量即启动失败。令牌与查询端 `QUERY_TOKEN` 配对，数据库连接串只交给查询端。
- `config/assets/` 映射到 `/assets/`。Grid Hero 不在源码目录中，镜像构建才注入。iPhone 可用 Safari「添加到主屏幕」；名称与图标由 `branding` 设置。独立窗口不代表支持离线访问。

## 访问边界

工程热力含获准的个人私有活动日汇总，不等同于 GitHub 个人资料页。工程目录仅收录额外审核的公开仓库及其关联项目。

部署需要服务端公开预载和同源档案路由（见 deploy/edge/conf/public.caddy）：只允许 GET /archive/v1/{media,sport,engineering}/index 或 /<公开 UUID>，不代理通用 query、管理路径或未处理的动态 SQL。域页内的 preview 请求由 Glance 发出。不要把浏览器直接连到查询服务。

首页、文娱、健康体育、工程及其页面内容接口均公开，无需登录。健康页的 7 个命名查询只读已审核的 `serving.sport_*` 图表视图，展示训练与睡眠统计、心率等相对时间曲线和抽稀轨迹图。图形可能被识别，公开数据可被复制。原始经纬度、具体地点、原始活动名、会话和设备标识及原始 JSON 不属于展示契约。查询令牌仅限服务间使用，不能交给浏览器。

启用 Glance 全站认证时，使用上游 `secret:make` 和 `password:hash` 生成所需值，配置 `auth.users`（用户名至少 3 个字符）及 `auth.secret-key`。密钥通过 `GLANCE_SECRET_KEY` 等运行时环境变量注入，不写入 Git、日志、前端或静态产物。
