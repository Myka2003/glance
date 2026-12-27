# 文娱组件装配 · 2026-12-27

本地验收通过，未发布。`config/pages/media.yml` 从 1,058 行、96,435 B 缩至 489 行、30,154 B。12 个组件实例共用 3 份模板；这减少配置重复，不是网页瘦身。文娱返回内容仍有 5,784,642 B。

## 装配入口

- `components.lock.json` 记录 `Myka2003/glance-{rating-card,poster-wall,list-strip}` 的完整提交 SHA，以及模板文件和 CSS 的 SHA-256。固定源文件名为 `<name>-template.txt` 和 `<name>.css`。不读取组件仓的接口、认证、示例 SQL 或部署配置。
- `config/components/*.txt` 是抽取并适配后的模板快照；`config/assets/app.css` 的 `components:begin` 至 `components:end` 段自动维护，每份样式只合并一次。其余样式仍归站点。站点端从模板外的 `options` 注入单位、分页标识和标签索引；同一 widget 内使用 STATS、RECENT 或 LISTS，其他 widget 不共享帧。列表的五张封面和尾卡都交给 `pw-jump.js` 处理跳转。
- 主 YAML 通过相对路径 `$include` 使用模板，Dockerfile 只复制三个允许的文件。组件内容不在运行时获取；CI 检查要能访问 GitHub。Grid Hero 仍按 Dockerfile 固定提交打包。

## 升级或回退

1. 先审查独立组件仓变更。用已审核的 commit 更新锁文件，使用该提交下 `sha256sum <name>-template.txt <name>.css` 的值更新两个摘要。不能因为校验失败就自动信任新内容。
2. 在站点仓执行 `node scripts/components.mjs --sync`，复查差异，再跑 `node scripts/components.mjs --check` 和 `node --test`。默认读取固定的 GitHub raw 地址。离线时可设置 `COMPONENT_SOURCE_DIR` 为含三个 `glance-*` 子目录的父目录，文件仍须通过锁定摘要。脚本只在全部源文件及模板契约校验通过后开始写入，按文件替换，非跨文件事务。
3. 在查询仓执行 `node scripts/query-lock.mjs ../glance-site/config/pages --check`。修改模板不应改变任何 SQL。检查镜像内 `config:validate` 和真实渲染后，锁文件与快照作为一个版本发布；失败时一起回退并沿用上一对已验收镜像。

## 验收证据

- 四个新增测试先失败后通过；站点 8、查询端 6、Grid Hero 打包 2 项通过。固定提交联网校验及重复同步均显示 `3 locked components, 0 changes`。故意更改临时副本的一份 CSS 后校验拒绝写入，4 个输出的 SHA-256 全部不变。
- 公开镜像重新构建并通过 Glance 0.8.8 校验。文娱内容 200、0 个组件错误、235 张海报、20 条 Review，两个区域均按部/张/款/本显示。3 个非空列表的锚点分别全部为 0、1、2。两档宽度点击游戏后均只显示游戏墙。公开健康页及内容路由均为 404；本地完整模式仍为 200、30 条活动。
- Chromium 验收：1440px 桌面与 390px 手机，深浅主题共 4 张截图，水平溢出均为 0。桌面默认墙显示 24 格，手机 6 格。与第一阶段截图比较，3 张 PNG 完全相同；手机深色差异仅在游戏首张封面可见区域（x=20–117、y=697–793），9,487 像素、单通道最大差 8/255，未发现布局偏移。原始截图位于 `~/.local/state/glance/2026-12-27-components/`。封面通过本机代理读取。
- 本次没有强行套用差异较大的热力、活动详情、轨迹及图表模板；这些变体尚未进入装配锁。未运行远端 CI 或独立 reviewer，不构成生产切换授权。
