# GitHub Actions → Coolify 连续交付

## 日常操作

- 在 `Myka2003/glance` 或 `Myka2003/lifelog-query` 推送 main，查看各自 Actions 的 verify 和 deliver。PR 不交付。仅当前 main 的完整验证成功后，才能替换该仓对应的镜像；另一个服务继续使用上一次验收过的摘要。跨仓切换在服务器串行。两者在同一个 Coolify 服务中。通过隔离验收后，候选 web 会在专用内网暂时作为 Caddy 的后备上游，覆盖主实例重建窗口；这不是多机高可用，也不保证在途请求零丢失。
- 摘要升级：查询端保留旧 preview.cols，新站只消费新的摘要和工程 wall。先上 query，更新兼容交付器后发 web。PRE_INSIGHTS_WEB 仍验旧年度行，之后只允许纯日历并校验可见条目分母。旧 engineering.js 仅供回退，由原入口仍放行，当前镜像不包含、页面不请求。回退顺序 web → 接收器 → query。
- 档案版本按 schema → query → 路由与接收器 → web 的顺序。临时备用 query 仅在内部 handoff 网络保持，入口只透出已审查的索引和单项。上一代 web 保留原探针，回退先恢复 web，再恢复路由，最后对 query 做兼容回退。
- 工程页变更需先安装已审核的工程视图和兼容 query。`engineering_probe` 只接受按日汇总的六列热图和年度统计；前两代 web 镜像回退时保留工程页 404 契约。Caddy 和接收器不由 GitHub 工作流写入，须单独审核其更新。
- **不要把依赖 main 当稳定版本。** 更新组件先发布组件仓，在站点运行 `node scripts/components.mjs --pin <name>`，检查并提交锁和生成物。Grid Hero 同理，提交更新后的 `GRID_HERO_REF`。组件仓的 push 不会直接改变站点。SQL 摘要、预载清单、封面发布、账号授权、基础 Compose 与接收器升级单独审核，不能由网页仓的构建产物修改。
- Actions 变量 `GLANCE_AUTO_DEPLOY` 设为 `false` 可暂停该仓后续自动交付。需要紧急暂停时还要停用对应的主机 socket 并核对在途任务，不要在切换中间直接杀进程。重试请在当前 main 上 **Re-run all jobs**，不要只重跑 deliver。手动 workflow_dispatch 仍为可选 GHCR 发布，不替换生产。
- 部署只接受同一个 verify 作业生成的镜像；传输不依赖服务器直接拉 GHCR。归档只留一天，公开仓的归档可能被公开读取，禁止把生产内容、密钥或私有页面打进镜像。Actions 中使用专用传输密钥；GitHub 上没有数据库、宿主管理员或 Coolify 控制面凭据。

## 接收器

适配 Debian 13 / Docker Engine / Compose v5、单机 Coolify 4.7.13。管理端保持回环且 API 关闭。PHP 适配器使用该版本自身的模型、解析校验、事务和 StartService 非拉取动作；升级平台时先暂停交付并复核接口。**接收器本身是主机受信代码，不能由交付任务自我更新**。只由管理员审核后独立安装。首次安装前：

1. 核对项目、服务、资源与端口约束。按 [单机部署适配](../edge/README.md) 已有独立运行时、封面及核准的基线 Compose，生产两镜像引用必须是已导入的 localhost 摘要。备份控制面、当前 Compose、运行时与镜像。Python 3、systemd、OpenSSH、Docker CLI 是主机依赖。
2. 生成两个不同的 Ed25519 专用密钥，不复用管理员或其他业务凭据。仅将公钥和本目录经审核的代码放到服务器上。以管理员身份在该目录执行 `bash install.sh <基线文件> <服务UUID> <web.pub> <query.pub>`。脚本仅用于首次安装，不覆盖已有状态。安装后验证两个系统账号不能执行任意 shell、无 sudo 和 Docker 组权限，authorized_keys 为 root 所有且 restrict 强制固定命令。两条 systemd socket 只接受对应账号的本机 Unix 流。
3. 每仓最终阶段的 Docker 基础镜像固定 linux/amd64 摘要。用可信镜像源预拉对应摘要后，管理员分别执行 `python3 -I /usr/local/lib/glance-ship/layers.py <web或query> <镜像名@sha256:…>` 预热主机缓存。Actions 只省略受测 OCI 归档中与固定底层逐一匹配的 blob，镜像配置和应用层不重建；主机重组并复核 SHA-256。归档超过 8 MiB、缓存缺失或摘要不符会停止发布。升级基础镜像需协调预热，禁止改用未验证的 latest。
4. 各仓单独设置 Actions Secrets：`GLANCE_HOST` 为目标主机，`GLANCE_HOST_KEY` 为独立核准的 `ssh-ed25519 <base64>` 主机公钥，`GLANCE_SHIP_KEY` 为仅属于该角色的传输私钥。通过标准输入录入，不进 Git 或命令行。启用各自的 `GLANCE_AUTO_DEPLOY=true`。主机密钥变动时失败关闭，切勿跳过校验。
5. 校验命令：`python3 -B -m unittest discover -s deploy/delivery`。主机管理员复核：`python3 -I /usr/local/lib/glance-ship/ship.py check`。如需撤权，停用对应 socket 并撤销强制命令公钥及 GitHub Secret。

## 发布保护

接收器限制归档大小、验证摘要，再向 GitHub 公共 API 独立核对仓库、工作流、作业、分支、当前提交及由验证作业输出的归档摘要。凭传输密钥本身不能选择任意镜像。API 不可达、匿名限额用尽、Compose 有手工改动、空间不足或版本过期时停止，不绕过门禁。需保护 main 及工作流写权限，能修改应用代码的人可以改变该服务使用自身运行时权限的方式。

仅从主机已核定的模板替换对应镜像摘要，不执行上传脚本、不接受上传的 Compose。隔离 Compose 仅绑定回环测试端口，使用相同的只读权限，确认真实预载、公开内容、同源封面及私有路径拒绝。要求入口使用配套的 `glance-edge_handoff` internal 网络；仅已验收的候选 web 临时进入该网络，查询服务不接入。通过后提交给 Coolify 并核对实际运行镜像、容器健康、监听范围及内容。检查失败恢复上一对。公网反代与域名不属于应用变更，发布后仍应做外部 HTTPS 及浏览器验收。

## 回滚

管理员查看 `/data/glance/delivery/state.json` 的 current/previous 标签。确认无在途部署，用 `python3 -I /usr/local/lib/glance-ship/ship.py rollback` 切回上一对，再运行 check 和机外验证。回滚成功后前后两版互换。存在 pending 表示中途受阻，自动拒绝下一次交付：先比对 Coolify 原始配置、运行摘要、健康状态和最后一对已验收镜像，再由管理员处理。如果已确认回退完成，由管理员执行 `python3 -I /usr/local/lib/glance-ship/ship.py confirm-restored`，核对通过后自动归档中断记录并恢复接收。不可只删除 pending 或重置基线。保留恢复所需镜像，不执行全局清理。低于 4 GiB 可用空间停止接收新版本；定期复核磁盘与过期制品。
