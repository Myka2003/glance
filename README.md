# glance

个人 Glance 仪表盘，跑在 Vercel 容器上。

## 结构

```
Dockerfile            # Vercel 容器构建入口（内容同下）
Dockerfile.vercel     # 同上；两个名字都放，避免平台识别差异
config/glance.yml     # Glance 全部配置
```

官方镜像的 ENTRYPOINT 是 `/app/glance --config /app/config/glance.yml`，
所以只需把 `config/` 拷到 `/app/config`，无需覆盖 CMD。

## 部署

Vercel → New Project → 选本仓库 → Deploy。

- Framework Preset：Container（若显示 Other 也不用管，有 Dockerfile 即自动接管）
- 环境变量：**只需一条**

| Name | Value |
| --- | --- |
| `PORT` | `8080` |

`PORT` 的原因（Vercel 官方 [Port resolution](https://vercel.com/docs/functions/container-images)）：
容器默认只往 **80** 端口转发，可用项目设置里的 `PORT` 环境变量覆盖。
Glance 配置里监听的是 8080，不设这条就会 502。
另：容器以非 root 运行，绑不了 80 这种低端口，所以不能把 Glance 改成 80 来绕开。

## 访问控制：当前公开

配置里**没有** `auth` 段，所以任何人打开域名都能直接看，不跳登录。

Glance 只在 `auth.users` 非空时才要求 `secret-key`
（`internal/glance/config.go` 的 `isConfigStateValid`），所以整段删掉即可，
不需要 `GLANCE_SECRET_KEY` 环境变量。

已验证：匿名 `GET /` → 200（不再 303）；`/login` → 404；
匿名 `GET /api/pages/home/content` → 200，各 widget 正常渲染。

### 以后要加回登录

把这段加回 `config/glance.yml` 顶层：

```yaml
auth:
  secret-key: ${GLANCE_SECRET_KEY}
  users:
    riffer:
      password-hash: $2a$10$...   # docker run --rm glanceapp/glance password:hash '新密码'
```

同时在 Vercel 加环境变量 `GLANCE_SECRET_KEY`，值用
`docker run --rm glanceapp/glance secret:make` 生成。

**为什么 secret-key 不能进仓库：** Glance 用它的前 32 字节做 HMAC 密钥来签会话 token
（`internal/glance/auth.go`，token = `HMAC(username_hash ‖ expires)`）。
拿到的人可以**离线伪造任意用户的有效登录态，完全绕过密码**。
它等价于一把万能钥匙，不是普通盐值。

用户名至少 3 个字符，否则 Glance 拒绝启动
（实测报错：`usernames must be at least 3 characters`）。

## 改配置前先校验

配置写错 Glance 会直接不启动。本地先验一遍：

```bash
docker run --rm -v "$PWD/config:/app/config:ro" glanceapp/glance \
  --config /app/config/glance.yml config:validate
```

无输出 = 通过。

### 已知坑：列必须与 widgets 同级

下面这种缩进会把 `- size: full` 当成一个 widget，启动时炸：

```yaml
      - size: small
        widgets:
          - type: clock
          - size: full        # ← 错：这个缩进在 widgets 下面了
            widgets:
              - type: rss
```

正确是两列平级：

```yaml
      - size: small
        widgets:
          - type: clock
      - size: full
        widgets:
          - type: rss
```

报错长这样：`widget 'type' property is empty or not specified`。

## 当前内容

- 左列（small）：时钟（24h）、深圳天气
- 右列（full）：Hacker News、Hacker News RSS

## 加到 iPhone 主屏（PWA）

Glance 原生支持 PWA，不用装任何东西。本站实测：

| 项目 | 响应 |
| --- | --- |
| `/manifest.json` | 200，`display: standalone`、`start_url: /` |
| `apple-mobile-web-app-capable` | `yes` |
| `apple-touch-icon` | 512×512 PNG，200 |
| `theme-color` | `#151519` |

iPhone Safari → 分享 → 添加到主屏幕，打开就是无地址栏的独立窗口。

图标和名字跟着仓库走，不依赖任何外部存储：

```yaml
server:
  assets-path: /app/config/assets   # 容器内路径，Dockerfile 已把 config/ 拷到 /app/config

branding:
  app-name: "Home"                   # 主屏图标下面显示的名字
  app-icon-url: "/assets/app-icon.png"
  favicon-url: "/assets/favicon.svg"
```

`config/assets/` 里的文件会被服务在 `/assets/` 下。换图标就替换那两个文件，
想改名字只改 `app-name` 一行。

注意 `assets-path` 写的是**容器内**路径。本机直接跑官方二进制校验会报
`assets directory does not exist: /app/config/assets`，这是预期的——
那条路径只在镜像里成立。

### 一个已知缺口：没有 service worker

`/sw.js` 和 `/service-worker.js` 都是 404，Glance 没做离线缓存。
所以能安装、能独立窗口运行，但断网时是浏览器报错页。
iOS 加主屏本来就不强依赖 SW，日常用差别不大。

## 备注

- `proxied: true` 是给 Vercel 反代用的，让 Glance 从 `X-Forwarded-*` 拿真实 IP。
  当前无 auth，这一项对访客无感；加回登录后它决定防爆破是否按真实 IP 计数。
- 当前仓库里**没有任何凭据**。加回 auth 时才会出现 `password-hash`，
  且 `secret-key` 必须走环境变量。
- Neon 数据库与本仓库无关，是下一步「个人时间线」用的，届时由另一个 Next.js 项目连接。
  到那时若时间线页面含隐私数据，应改用 Glance 的多页 + 单页鉴权，而不是只靠公开域名。

## 设计标准

本容器是无状态消费者，UI 必须遵循数据底座仓库的设计标准：
`Myka2003/lifelog-db-schema` 的 `docs/2026-12-09-glance-ui-design-standard.md`
（字号阶梯、语义颜色、原生列表类、星星/热力图规范）。

要点：根字号 10px，只用 `size-h1…h6/base` 七档；颜色只用语义变量；
条目标题 `h3`、元信息 `h6`、短评 `h5`；禁止裸写小于 11px 的字号。
改模板前先核对该文档第六节验收清单。

### 作品条目卡组件

文娱页影视/音乐/游戏/读书四卡共用 `Myka2003/glance-rating-card`
（通用作品条目卡：同一套模板复制四份，只改 `medium`）。
改版式先改该仓库的模板/CSS，再同步回 `config/glance.yml` / `config/assets/app.css`，
不要四张卡各改各的。

### 海报墙组件

文娱页四面海报墙（影视/音乐/游戏/读书 group 标签页）共用 `Myka2003/glance-poster-wall`
（通用海报墙：同一套模板复制四份，只改 `medium`）。改版式先改该仓库的模板/CSS，
再同步回 `config/glance.yml` / `config/assets/app.css`，不要四面墙各改各的。

### List 总览条组件

文娱页每个媒介标签内，海报墙上方有一行 List 总览（Letterboxd 式横排拼条），
由 `Myka2003/glance-list-strip` 提供（独立仓库：模板/CSS/五列契约 c0..c4）。
点某条展开即复用同媒介海报墙。改总览版式改该仓库，再同步回 `config/glance.yml`。

## 本地开发（无状态）

```bash
./dev.sh        # 默认 18080 端口，直读 config/glance.yml
./dev.sh 8080   # 指定端口
```

- 二进制来自 nix 缓存（`nix run nixpkgs#glance` 0.8.5，与线上 0.8.8 同大版本）；
  仓库配置本身不动（`assets-path: /app/config/assets` 是容器路径，dev.sh 临时改写）。
- 数据仍走 Grafana Viewer Token（`~/.config/glance/grafana-viewer.token` 注入环境变量，不进仓库）。
- 改 `config/glance.yml` 或 `config/assets/app.css` 后重启 dev.sh；上线仍走原 Vercel 部署。
