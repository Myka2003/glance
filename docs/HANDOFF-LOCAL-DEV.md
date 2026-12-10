# Glance 无状态站点 · 本地开发交接

> 给接手 agent 的最短路径：读完这一页就能继续改，不用回翻聊天记录。
> 站点本身是无状态消费者：配置在仓库 `config/`，数据只读 Grafana→Neon 派生视图，不写业务库。

## 现在在哪

| 项 | 值 |
|---|---|
| 本地仓库 | `/home/riff/项目/glance-site`（`Myka2003/glance`，`main`） |
| 线上 | `https://www.chenmingkai.com`（Vercel 容器，`glanceapp/glance:v0.8.8`） |
| 本地服务 | `http://127.0.0.1:18080`（`./dev.sh`，改配置重启即生效） |
| 二进制 | nix 缓存 `glance 0.8.5`（`/nix/store/*-glance-0.8*/bin/glance`），与线上差两个小版本 |
| 头部提交 | `6104805`（本地 validate 修复 + `dev.sh`） |

`/tmp/glance-repo` 是同一仓库的旧副本（还带着 `.vercel/`），不要再往那改；后续只改 `glance-site`。

## 怎么跑

```bash
cd /home/riff/项目/glance-site
./dev.sh          # 默认 18080；./dev.sh 8080 指定端口
# 数据走 Grafana Viewer Token：~/.config/glance/grafana-viewer.token（0600，注入 env，不落盘）
```

- 仓库里 `config/glance.yml` 的 `assets-path: /app/config/assets` 是容器路径，不要改；
  `dev.sh` 启动时临时改写为本机绝对路径并改端口，退出即删。
- 改 `config/glance.yml` / `config/assets/app.css` 后重启 `dev.sh`（Glance 无热重载）。
- 校验先行：先用二进制 `config:validate` 查模板（assets 路径报错先看路径，再看模板括号）。

## 页面与组件（改哪找哪）

| 页面 | 内容 |
|---|---|
| Home | Grid Hero（`head-widgets` iframe，全宽）+ `small` 列（时钟/天气/Apps）+ `full` 列文娱总览链接 |
| 文娱 | 热力图（`head-widgets` 全宽）→ `small` 列四列表 → `full` 列海报墙 `group`（影视/音乐/游戏/读书） |
| 健康体育 | 运动热力（`head-widgets`）→ `small` 列最近活动 → `full` 列详情/周训练量/睡眠分期 |

通用组件仓（只放模板/CSS/契约，不放 Lifelog 业务 SQL/表名）：

- `Myka2003/glance-poster-wall` — 海报墙：容器三档（>1100 约 150px / 651–1100 约 118px / ≤650 两列）+
  客户端分页（桌面 24 条/页、手机 6 条/页，上/下一页 + 页码）+ 标准高 3 行；格子只留短评+五星一行。
- `Myka2003/glance-list-strip` — 列表总览条：始终 5 张叠放封面，`frameless: true`（boardless），
  bleed 安全区在 strip 外层；白边按海报宽缩放。
- `Myka2003/glance-heatmap` / `glance-rating-card` / `glance-line` / `glance-stackbar` — 既有通用件。

业务 SQL 只放数据底座仓 `Myka2003/lifelog-db-schema` 的 `db/queries/`（如 `list-strip.sql`、`rating-card-recent.sql`）。

## 已知约束（踩过的坑，改之前先看）

1. **模板函数**：无 `slice` / `le` / `seq` / `splitList`。算术只有二元 `add/sub/mul/div/mod`，
   三个操作数必须嵌套写，如 `(add (add $y $bandH) 2.0)`，不能写 `(add $y $bandH) 2.0)`。
2. **容器查询**：`@container` 必须挂在祖先节点上，元素不能查自己。列表条容器在 `.lifelog-list-strip`，
   不在 `.lifelog-list-covers` 上。
3. **孤儿 `</div>` 会把 widget 弹出列**：删模板片段时数一遍开闭标签（小列段开/闭必须相等），
   否则后续 widget 被浏览器纠错搬出列、尺寸全乱。
4. **Vercel 部署额度**：免费版每日 100 次部署（`api-deployments-free-per-day`），超限后 `www` 停在旧版，
   需等额度恢复或清理 VCR 镜像（上限 50，`vercel vcr image ls/delete`）。本地开发不受影响。
5. **主题**：`theme:` 段不设 = 上游默认深色 + 内置浅色预设（cookie `theme`，右上角可切）。
   数据色已抽成 `--lifelog-*` 变量（深色默认 / `[data-scheme="light"]` 一套），模板不再写死 hex；
   加新图表色先加变量、两套都给。
6. **UI 标准**：字号只用 `size-h1..h6/base`（根 10px，≤550px 根 9.4px 是上游行为）；
   颜色只用语义变量；新域 = 新 `pages[]`，不在旧页堆卡。细则见底座仓
   `docs/2026-12-09-glance-ui-design-standard.md`。

## 常用验收

```bash
curl -s --noproxy '*' http://127.0.0.1:18080/api/pages/%E6%96%87%E5%A8%B1/content/ | grep -c widget-error   # 期望 0
curl -s --noproxy '*' http://127.0.0.1:18080/assets/app.css | grep -c lifelog-frame                          # 期望 >0
```

本机无全局 `docker`/`go`/`psql`：Go 模板校验靠 glance 二进制 `config:validate`；
截图可用仓库外既有 CDP 工具（`grid-hero/tests/cdp.mjs`），注意本机代理会拦图床，
截图空白先查代理再怀疑布局。
