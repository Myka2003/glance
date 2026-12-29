# Glance · 个人主页

`chenmingkai.com` 的站点装配仓。用上游 Glance 渲染页面，用 `lifelog-query` 读取 Neon。站点只保存配置、资源和临时缓存，不存业务数据，不需要 Grafana。

- [组件开发与运行约定](docs/component-runtime.md) · [资源实测](docs/2026-12-27-runtime-results.md) · [本地开发、部署与回退](docs/HANDOFF-LOCAL-DEV.md)
- [设计与退出边界](docs/2026-12-27-glance-paas-design.md) · [部署适配与 HTTPS 入口](deploy/edge/README.md)
- [数据模型](https://github.com/Myka2003/lifelog-db-schema/blob/main/docs/2026-12-02-lifelog-data-model.md) · [Glance UI 标准](https://github.com/Myka2003/lifelog-db-schema/blob/main/docs/2026-12-09-glance-ui-design-standard.md)

## 页面

| 页面 | 全宽头部 | 主列 `full` | 侧列 `small` |
| --- | --- | --- | --- |
| Home | Grid Hero iframe | 文娱入口 | 时钟、深圳天气、Apps 探活 |
| 文娱 | 按年热力图 | 影视、音乐、游戏、读书列表条 → 同媒介海报墙标签，客户端分页 | 四类 Review |
| 健康体育 | 运动热力图 | 最近一场详情、周训练量、睡眠分期 | 最近活动与轨迹缩略图 |
| 工程 | GitHub 个人活动热力图 | 年度活动、活跃天数、年内最长连续 | — |

窄屏默认显示第一个 `full` 列，用底部圆点切列。首页动画由浏览器运行，不需要单独的 Web 服务。

## 改动入口

| 改什么 | 仓库或文件 |
| --- | --- |
| 页面布局、查询装配、模板实例 | [config/glance.yml](config/glance.yml) |
| 公共主题、按需渲染与跨组件跳转 | [site.css](styles/site.css)、[runtime.mjs](config/assets/visuals/runtime.mjs)、[pw-jump.js](config/assets/pw-jump.js) |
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

工程仅展示已选个人仓库的日总量与年度汇总，含获准的私有活动，不等同于 GitHub 个人资料页。

首页、文娱、健康体育、工程及其页面内容接口均公开，无需登录。健康页的 7 个命名查询只读已审核的 `serving.sport_*` 图表视图，展示训练与睡眠统计、心率等相对时间曲线和抽稀轨迹图。图形可能被识别，公开数据可被复制。原始经纬度、具体地点、原始活动名、会话和设备标识及原始 JSON 不属于展示契约。查询令牌仅限服务间使用，不能交给浏览器。

启用 Glance 全站认证时，使用上游 `secret:make` 和 `password:hash` 生成所需值，配置 `auth.users`（用户名至少 3 个字符）及 `auth.secret-key`。密钥通过 `GLANCE_SECRET_KEY` 等运行时环境变量注入，不写入 Git、日志、前端或静态产物。
