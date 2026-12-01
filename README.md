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
- 环境变量：**必须**加两条

| Name | Value |
| --- | --- |
| `PORT` | `8080` |
| `GLANCE_SECRET_KEY` | 自己生成，见下节 |

`PORT` 的原因（Vercel 官方 [Port resolution](https://vercel.com/docs/functions/container-images)）：
容器默认只往 **80** 端口转发，可用项目设置里的 `PORT` 环境变量覆盖。
Glance 配置里监听的是 8080，不设这条就会 502。
另：容器以非 root 运行，绑不了 80 这种低端口，所以不能把 Glance 改成 80 来绕开。

## secret-key 必须放在仓库外

配置里写的是 `secret-key: ${GLANCE_SECRET_KEY}`，真值只存在于 Vercel 环境变量。

**为什么不能写进仓库：** Glance 用它的前 32 字节做 HMAC 密钥来签会话 token
（`internal/glance/auth.go`，token = `HMAC(username_hash ‖ expires)`）。
拿到 secret-key 的人可以**离线伪造任意用户的有效登录态，完全绕过密码**。
所以它等价于一把万能钥匙，不是普通盐值。

生成一个新的：

```bash
docker run --rm glanceapp/glance secret:make
```

或本机有官方二进制时：

```bash
./glance secret:make
```

输出是 89 字符的 base64（64 字节）。粘进 Vercel 时**不要多加换行或空格**——
Glance 会校验长度，多一个字节就启动失败。

换掉 secret-key 会让所有已签发的 session 立即失效（表现为所有人被踢回登录页），
这是预期行为。

## 登录

配置里启用了 Glance 内置认证（`auth` 段），未登录访问会 303 跳 `/login`。

密码以 bcrypt hash 保存，明文不在仓库里。改密码：

```bash
docker run --rm glanceapp/glance password:hash '新密码'
```

把输出替换 `config/glance.yml` 里的 `password-hash`，提交即可（Vercel 自动重新部署）。

用户名至少 3 个字符，否则 Glance 拒绝启动
（实测报错：`usernames must be at least 3 characters`）。

## 改配置前先校验

配置写错 Glance 会直接不启动。本地先验一遍（注意要把 secret-key 传给容器，
否则会报 `environment variable GLANCE_SECRET_KEY not found`）：

```bash
docker run --rm -e GLANCE_SECRET_KEY="$GLANCE_SECRET_KEY" \
  -v "$PWD/config:/app/config:ro" glanceapp/glance \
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

## 备注

- `proxied: true` 是给 Vercel 反代用的，让 Glance 从 `X-Forwarded-*` 拿真实 IP；
  否则防爆破会把所有访客当成同一个 IP。
- 本仓库配置里唯一剩下的凭据是 `password-hash`（bcrypt）。密码是 20 位随机字符，
  62^20 的搜索空间下离线爆破不可行，所以放在仓库里可接受；
  但仓库若公开，建议仍把可见性改成 private（Settings → General → Danger Zone）。
- Neon 数据库与本仓库无关，是下一步「个人时间线」用的，届时由另一个 Next.js 项目连接。
