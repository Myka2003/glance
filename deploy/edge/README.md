# 公开站点的可选部署适配

通用入口仍是站点根目录的 Compose。这里的 Compose **只部署 Caddy**，用于已有容器网络且平台未占用 80/443 的单机环境。不要与 Coolify 的默认代理并行抢占端口，不要将面板、查询服务或健康页面挂到该入口。实际主机地址、数据库 URI、访问令牌、证书和备份不放在仓库中。

## 预装镜像的候选环境

1. 先用站点、查询端工作流验证两个公开镜像。检查最终运行环境的镜像摘要。若通过离线导入发布，两行的锁文件依次填写目标机的 `localhost/glance-web@sha256:…`、`localhost/glance-query@sha256:…`。不要用镜像 ID 代替仓库摘要。
2. 仅在首次准备候选时，从可信来源独立确认读库的池化主机名，作为 `PUBLIC_READER_HOST` 传给 `scripts/prepare-candidate.sh`。在受控的宿主机上，使用标准输入传入一行受限读库 URI，不在命令行放凭据。脚本需要预建的私有 `/data/glance`，若 runtime 已存在则退出。
3. 可选：在查询仓执行 `node scripts/query-lock.mjs ../glance-site/config/pages --public-manifest`，只读安装到 runtime/query/public.json。公开封面按数据仓的发布清单逐文件校验，安装到 `/data/glance/assets/<release>/`，含 assets.json 和 release/。不要发布原始数据目录。
4. 在能加载 Node 包 `yaml` 的环境执行 `node scripts/coolify-candidate.mjs <lock> --preload --covers=<release>`，审核生成的 Compose 后再导入。无封面包时省略 `--covers`；无预载时两个参数都省略。先从回环验证页面真实数据和拒绝路径。不要将运行配置或生成的清单发到 GitHub。

## HTTPS 入口

- 入口优先访问主站 `web:8080`；[自动交付](../delivery/README.md)期间临时接入 `glance-edge_handoff` 网络的 `ship-standby:8080` 是第二上游，平时该网络只有入口。变更入口前先暂停自动交付，避免破坏正在进行的切换。
- 解析 `deploy/edge/compose.yaml` 前设置受控配置：`GLANCE_NETWORK` 为已有且仅承载本站的 Docker 网络，`PUBLIC_IP` 为已核对归属和接入要求的公网 IPv4。目标网络须能解析 `web:8080`、`query:18083`。档案浏览请求仅放行精确 GET 索引/公开 UUID，去掉 Cookie 与令牌，所有其他数据路径拒绝；`ship-index:18083` 仅在隔离验收后临时提供后备。镜像按摘要预装，state/ 只允许 UID 10002 读写，目录权限 0700，勿清理证书卷。
- 保持 `ROUTES=closed`，先验证配置、80/443 可达性及 Let's Encrypt shortlived IP 证书，HTTPS 业务应为 503。仅在链路验证成功后把 ROUTES 设为 public 并重建入口。不能通过跳过 TLS 验证进行验收。证书由 Caddy 自动续签，另需监控到期日。
- 从站点根目录运行 `GLANCE_PUBLIC_ORIGIN=https://<IP> CHECK_IMAGES=1 node scripts/verify-browser.mjs`，要求相邻 Grid Hero 测试工具及 Chromium。另查未知 Host 421、目录及管理路径 404。站点镜像、查询镜像和封面发布目录一起记录版本。
- 回退：保持其他参数不变，切回 closed 并重建入口；完全撤回则仅在本目录执行 `docker compose down`。从回环入口复查上一组应用版本，不删除证书、应用网络和数据，不运行全局资源清理。更换应用网络前先摘除此入口。
