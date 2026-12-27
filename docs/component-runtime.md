# 组件与容器运行约定

这是新的维护入口。旧的迁移盘点、三组件装配记录和性能对照是历史证据，不是日常操作指南。

## 新增组件时改哪里

组件仓的 `component/` 是可发布接口。根目录的旧单件示例保留作参考，站点不导入它们的请求配置。一个组件只需要以下文件：

```text
component/
  template.txt   Glance 原生模板正文，不是整张 widget YAML
  style.css      该组件的样式，使用站点语义变量
  view.mjs       可选；只有需要交互或可视区域渲染的组件才提供
```

模板只知道帧的列序和 options，不能带 SQL、环境变量、脚本或二次 include。静态条目优先用模板。重图表用以下形式：

```html
<lifelog-visual data-type="spark" data-values="{{ .JSON.String "results.series.frames.0.data.values" }}"></lifelog-visual>
```

`data-type` 等于注册名。由 Glance 的 HTML 模板转义 JSON，浏览器用 `JSON.parse` 解码，动态文本使用 `textContent`。`view.mjs` 导出同步 `mount(root, columns, {svg, label, tip, signal})`；每列一组等长值。`svg` 和 `label` 负责创建节点，`tip()` 返回可复用的提示函数。组件监听使用 `{signal}`，额外的 ResizeObserver、计时器和动画在 abort 时释放。不要在模块顶层抓数据、挂监听或轮询。列表、Review、轨迹缩略图不需要 JS 模块。

站点 `config/assets/visuals/runtime.mjs` 负责等待实际可见、按需导入、检查帧、解绑和错误隔离。不要在这里加 `if (name === ...)`。`styles/site.css` 是全局主题和容器样式真源，`app.css` / `local.css` 以及 `config/components/{public,private}`、`config/assets/visuals/{public,private}` 都是生成物。

1. 在组件独立仓完成测试和本地提交。把仓库名填到站点 `components.json` 的 `public` 或 `private` 下；默认先用 private。两个范围不能重名。没有资产就不应注册空组件。
2. 在页面用 `$include: ../components/private/spark.txt` 装配。地址、查询和单位由页面提供；业务 SQL 由数据仓维护，修改前后对照查询授权。公开页面不得引用私有包。
3. 在站点仓运行 `node scripts/components.mjs --pin spark`。按同级目录下的组件 Git HEAD 锁定，未提交内容不生效。其他目录用 `COMPONENT_SOURCE_DIR` 指定仓库父目录。`--pin` 是显式版本更新，不跟随浮动分支。
4. 运行 `node scripts/components.mjs --check` 和 `node --test`，检查锁文件、快照及页面 diff。更新范围或删除组件时，先核对并移除失效的旧快照；多余文件会使检查失败。版本和产物一同发布或回滚。`--sync` 按锁定版本重新生成（设置 `COMPONENT_SOURCE_DIR` 时从本地 Git 取，否则从 GitHub 取）；`--verify-upstream` 仅核验已发布源，正式发布前必须通过。

Grid Hero 是独立 iframe 站点，仍按 Dockerfile 的 `GRID_HERO_REF` 取固定版本，不和数据图表共享渲染运行时。正式镜像需要该提交可从上游读取。`GRID_HERO_ARCHIVES` 可指向可信的同格式内部归档镜像；不要将含密钥的 URL 当构建参数。

## 服务预算与排空

生产部署声明只在 `compose.yaml`。限制是上限，不是平台账单或闲时占用。若平台忽略 Compose，必须在平台控制台设置对应资源和终止宽限，并从 cgroup 或平台指标复验。

| 服务 | cgroup 限制 | 运行时约束 | 健康检查 |
| --- | --- | --- | --- |
| web | 1 CPU、256 MiB、64 PID | `GOMAXPROCS=1`，Go 软内存目标 192 MiB | `/api/healthz`，不渲染首页 |
| query | 0.5 CPU、192 MiB、64 PID | V8 老生代 96 MiB；请求、查询、缓存均有限额 | `/api/health`，不访问数据库 |

两服务的镜像探活间隔 60 秒；使用轻量 HTTP 工具，不为探活启动 Node。两者均有 15 秒容器退出宽限。查询服务收到 SIGTERM 后停止接入，默认 10 秒后中断残留工作；Glance 仍使用上游二进制，不能把终止宽限当作 HTTP 排空保证，发布时应先在反代摘流。平台闲置休眠、最小副本数和费用上限是平台配置，不靠业务进程自行退出。

## 复测方法

- 基础：`node --test`；查询仓执行 `node --test`、`node scripts/query-lock.mjs ../glance-site/config/pages --check`；Grid Hero 仓执行 `node --test tests/*.test.mjs`、`node tests/grid-browser.mjs`。
- 浏览器：按 [本地交接](HANDOFF-LOCAL-DEV.md) 运行站点。`PORT=18085 node scripts/verify-browser.mjs` 验收公开镜像；只在受控回环本地模式执行 `PORT=18085 node scripts/verify-browser.mjs --local`。脚本复用同级 Grid Hero 的 CDP 工具，`GLANCE_CDP` 可以改路径。`GRID_SCREENSHOTS` 设置本地截图目录，`CHECK_IMAGES=1` 要求封面真实加载；仅开发机需代理时，另设 `GLANCE_COVER_PROXY=1`、Node 代理和回环 NO_PROXY。
- 性能：Linux 上设置 `GLANCE_BIN` 为目标版本，注入开发用 `LIFELOG_QUERY_TOKEN`，`LIFELOG_QUERY_URL` 仅允许回环地址。运行 `node scripts/bench-render.mjs [站点目录 ...]`；私有模式额外设 `GLANCE_PROFILE=local`。先将已授权查询的响应缓存在本次进程内存里，再对各版本分别重启 Glance，交叉测三次冷请求和每次后续五次热请求。若前后版本 SQL 不同，需用兼容的只读数据源，不能为比较而放开线上查询授权。打印的 CPU 和峰值 RSS 只属于 Glance。脚本不落盘明细。
