# 文娱重复组件装配 Implementation Plan

**Goal:** 把文娱页的 12 份重复模板收敛为 3 份独立组件的版本化快照，保留 4 组业务参数及 SQL。仅本地开发，不发布、不触及数据写入。

**Architecture:** 使用原生 `$include` 和 `options`，不新增站点配置语言。固定上游完整 SHA，只提取模板正文和样式，拒绝上游数据源、令牌及任意配置。同步脚本在构建前校验；日常运行使用已装配快照，不依赖组件站点可用。Grid Hero 保持已有 Docker 固定版本。热力、详情、轨迹、图表的业务变体需要另行对齐后再处理。

**Tech Stack:** Node 24 内置库、Glance 0.8.8、Dockerfile、Chromium。

- [x] 对照站点基线与独立仓版本，确认站点特有的列表跳转适配及样式覆盖顺序。保留回退副本。
- [x] `tests/components.test.mjs` 先红后绿：四组参数、单模板复用、锁定提交、上游格式变化时停止、无域外配置或 SQL 进入模板。
- [x] `components.lock.json`、`scripts/components.mjs`：显式同步与只读复核，全部验证后再更新。修改 `config/pages/media.yml`，不改业务 SQL；更新 CSS、镜像白名单和 CI。
- [x] 核对 `queries.lock.json`、运行两仓测试、验证镜像、真实页面与两套主题两档视口、列表跳转、健康隔离，记录未完成项目。
