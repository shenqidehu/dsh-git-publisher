# dsh-git-publisher

把 GitHub / AtomGit 账号接进 [DeepSeek Harness](https://github.com/deepseek-ai)，把任意本地目录一步发布成远程仓库；也可以把插件包直接推送到 npm。创建仓库、初始化 git、提交、推送、`npm publish`，都能在一个工具调用或一次点击里完成。

## 特性

- **账号连接**：在设置页绑定 GitHub、AtomGit、npm 的访问令牌，绑定前调用平台 API 校验并读取登录名；支持随时断开。
- **一键发布仓库**：创建远程仓库（个人或组织）→ `git init`（目录还不是仓库时）→ `git add -A` / `git commit` → 配置 `origin` → `git push`，返回仓库网页地址。
- **插件专用 npm 推送**：读取目录里的 `package.json`，用已保存的 npm 令牌执行 `npm publish`，支持 `tag`、`access`、`dryRun` 和自定义 registry。
- **Agent 工具**：`repo_status`、`repo_publish`、`repo_account` 管理仓库发布；`npm_status`、`npm_publish`、`npm_account` 管理 npm 发布。
- **设置页面板**：账号连接、默认参数、仓库发布表单、npm 发布表单都在「代码托管发布」里；插件中心安装时同时提供「使用」和「设置」两个页签。
- **默认安全**：仓库默认私有；`origin` 已指向其他地址时默认拒绝覆盖；令牌不出现在命令行、`git remote`、`.npmrc` 或日志中。

## 安装

### 从本地目录安装

1. 打开 **设置 → 插件 → 添加插件**，选择本目录。
2. 在插件列表启用 **代码托管发布**。
3. 如果页面没有立即出现设置页，刷新一次页面或重启 DSH。

### 命令行安装

```bash
dsh plugin --profile desktop add link:/absolute/path/to/dsh-git-publisher
```

### 从 npm 安装（发布后）

```bash
dsh plugin --profile desktop add dsh-git-publisher
```

> 安装后 Host 半侧注册六个工具，浏览器半侧在插件中心或设置里注册「代码托管发布」页面。

## 连接账号

### GitHub

1. Settings → Developer settings → Personal access tokens，勾选 `repo` 权限。
2. 打开 **设置 → 代码托管发布**，把令牌粘进 GitHub 卡片，点「连接」。

### AtomGit

1. 头像 → 个人设置 → 访问令牌，新建令牌并授予仓库读写权限。
2. 粘进 AtomGit 卡片，点「连接」。

### npm

1. 在 npm 网站生成 **Granular Access Token**，勾选 *Read and write* 以及 *Automation*（或至少允许 publish）。
2. 粘进 npm 卡片，registry 默认 `https://registry.npmjs.org/`，私有 registry 可改成自己的地址。
3. 点「连接」。

令牌保存在 DSH 凭据服务（`dsh-git-publisher/github`、`dsh-git-publisher/atomgit`、`dsh-git-publisher/npm`）。如果当前 profile 没有凭据服务，会降级保存到 `~/.dsh/dsh-git-publisher-secrets.json`（权限 0600），设置页会显示当前存储方式。

## 使用

### 在设置页发布仓库

1. 打开 **设置 → 代码托管发布**。
2. 在「发布仓库」里填写本地目录的绝对路径，可选填仓库名和描述。
3. 点「预演」只查看计划；点「创建并推送」执行发布。

### 在设置页发布 npm 包

1. 在「发布 npm 包」里填写包含 `package.json` 的目录。
2. 选择 `tag`（默认 `latest`）和 `access`（默认 `public`）。
3. 点「预演」查看 `npm publish --dry-run` 的结果；点「发布到 npm」正式发布。

> `package.json` 的 `private` 必须为 `false`，否则 npm 会拒绝发布；同一个版本号不能重复发布。

### 在对话里发布

直接对 Agent 说：

> 把这个项目发布到 GitHub，仓库名 my-app，私有仓库。

> 把这个插件包发布到 npm，先预演。

Agent 会调用 `repo_publish` 或 `npm_publish`，默认使用当前会话的工作目录。

等价的仓库发布参数：

```json
{
  "provider": "github",
  "path": "D:/projects/my-app",
  "repo": "my-app",
  "private": true,
  "dryRun": false
}
```

等价的 npm 发布参数：

```json
{
  "path": "D:/projects/dsh-git-publisher",
  "tag": "latest",
  "access": "public",
  "dryRun": true
}
```

## 工具参考

### `repo_status`

查看账号连接状态与目录的 git 状态。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `provider` | `github` \| `atomgit` | 只查看某个平台；省略则返回全部 |
| `path` | string | 要检查的目录；省略则用当前会话工作目录 |

### `repo_publish`

发布本地目录到远程仓库。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `provider` | `github` \| `atomgit` | 平台；默认取插件设置 |
| `path` | string | 本地目录绝对路径；默认当前会话工作目录 |
| `repo` | string | 仓库名；默认用目录名 |
| `owner` | string | 仓库所属用户或组织；默认已连接账号 |
| `description` | string | 仓库描述 |
| `private` | boolean | 是否私有；默认取插件设置 |
| `branch` | string | 推送分支；默认 `main` |
| `commitMessage` | string | 自动提交使用的信息 |
| `skipCreate` | boolean | 不调用平台 API，直接推送到已有仓库 |
| `force` | boolean | 允许覆盖指向其他地址的 `origin` |
| `dryRun` | boolean | 只返回计划，不做任何修改 |

### `repo_account`

查看或修改仓库账号连接。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `action` | `status` \| `connect` \| `disconnect` | 操作类型 |
| `provider` | `github` \| `atomgit` | `connect` / `disconnect` 必填 |
| `token` | string | `connect` 使用的令牌 |
| `username` | string | 可选登录名覆盖 |

### `npm_status`

查看 npm 连接状态与目录里的 `package.json` 元数据（name、version、private）。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `path` | string | 包目录；省略则用当前会话工作目录 |

### `npm_publish`

发布本地包到 npm registry。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `path` | string | 包含 `package.json` 的目录；默认当前会话工作目录 |
| `tag` | string | 分发标签；默认 `latest` |
| `access` | `public` \| `restricted` | 包可见性；默认 `public` |
| `registry` | string | 覆盖 npm registry 地址 |
| `dryRun` | boolean | 执行 `npm publish --dry-run`，不真正发布 |

### `npm_account`

查看或修改 npm 账号连接。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `action` | `status` \| `connect` \| `disconnect` | 操作类型 |
| `token` | string | `connect` 使用的 npm 令牌 |
| `registry` | string | 可选 registry 地址 |

> 建议在设置页完成绑定。通过 `repo_account connect` / `npm_account connect` 传入的令牌会写入会话日志。

## 发布流程

### 仓库

1. 读取已连接账号的令牌（每次操作重新读取）。
2. 检查目录与 git；不是仓库时执行 `git init -b <branch>`。
3. `git add -A`，有变更时提交（缺少 git 身份时使用插件内置的兜底身份）。
4. 调用平台 API 创建远程仓库；已存在时复用。
5. 配置 `origin`（与目标不同且未传 `force` 时报错）。
6. 用临时 credential store 文件推送，推送结束立即删除临时文件。
7. 返回仓库地址、分支、提交和警告。

### npm

1. 读取已连接的 npm 令牌。
2. 检查目录、`package.json`、`private`、`name`、`version`。
3. 写临时 `.npmrc`（`//<registry-host>/:_authToken=...`，权限 0600）。
4. 执行 `npm publish --userconfig <tmp> --tag <tag> --access <access>`（`dryRun` 时加 `--dry-run`）。
5. 删除临时 `.npmrc`，返回包名、版本、tag 和包地址。

## 配置

插件配置保存在 `~/.dsh/dsh-git-publisher.json`：

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `defaultProvider` | `github` | 默认仓库平台 |
| `defaultPrivate` | `true` | 默认创建私有仓库 |
| `defaultBranch` | `main` | 默认推送分支 |
| `commitMessage` | `chore: publish via DSH` | 自动提交使用的信息 |
| `gitCommand` | `git` | git 可执行文件 |

## 安全说明

- 令牌只保存在 DSH 凭据服务（或 0600 权限的本地降级文件），不写入配置文件、README 或 git 历史。
- 仓库推送使用临时 credential store 文件；npm 发布使用临时 `.npmrc`。令牌不出现在命令行参数、`git remote` 或日志中，操作结束后立即删除临时文件。
- `origin` 已指向其他地址时默认拒绝覆盖，需要显式传 `force: true`。
- 仓库默认私有；设为公开时工具会返回警告。
- npm 发布前会拒绝 `private: true` 的包；`access` 默认 `public`，请确认包内容不含敏感信息。

## 自动发布（OIDC / Trusted Publishing）

仓库内置 `.github/workflows/publish.yml`：推送 `v*` 标签时，GitHub Actions 通过 npm Trusted Publishing（OIDC）发布，无需在仓库或 Secrets 里保存 npm token。

启用步骤：

1. 登录 npmjs.com，打开包 `dsh-git-publisher` → **Settings → Trusted Publishing → Add publisher → GitHub Actions**。
2. 填写：
   - Organization or user：`shenqidehu`
   - Repository：`dsh-git-publisher`
   - Workflow filename：`publish.yml`
   - Environment：留空
3. 推送标签触发发布：

```bash
git tag v0.2.0
git push origin v0.2.0
```

workflow 会先运行 `npm run verify`，再用 `npm publish --provenance --access public` 发布，并生成 provenance 证明。

## 开发与测试

```bash
npm run check    # node --check index.js && node --check client.js
npm test         # 插件逻辑测试 + 发布流程测试
npm run verify   # 以上全部
```

测试使用临时目录和假令牌，不会访问真实仓库或 npm，也不会修改你的账号。

## 目录结构

```
dsh-git-publisher/
├── index.js            # Host 半侧：账号、git、npm、工具、HTTP API
├── client.js           # 浏览器半侧：设置页与插件中心面板
├── cordis.patch.yml    # bundle 补丁
├── locale/             # 插件标题与描述（中/英）
├── docs/               # 详情页图片
├── icon.svg            # 插件图标
├── test/               # 测试
└── package.json
```

## 已知限制

- 需要本机安装 Git 并能在 PATH 中找到；设置页会显示检测到的 git 版本。
- 只支持 HTTPS 推送，不配置 SSH 密钥。
- 不会自动创建 `.gitignore`，也不会阻止大文件提交。
- npm 发布需要 Node.js / npm 在 PATH 中，且令牌具备 publish 权限。
- AtomGit 的组织仓库接口使用 `public` 整数（0 私有 / 1 公开），个人仓库接口使用 `private` 布尔值。

## License

MIT
