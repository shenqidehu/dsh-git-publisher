# dsh-git-publisher

把 GitHub / AtomGit 账号接进 [DeepSeek Harness](https://github.com/deepseek-ai)，并把任意本地目录一步发布成远程仓库：创建仓库、初始化 git、提交、推送，全部在一个工具调用或一次点击里完成。

## 特性

- **账号连接**：在设置页绑定 GitHub、AtomGit 的访问令牌，绑定前调用平台 API 校验并读取登录名；支持随时断开。
- **一键发布**：创建远程仓库（个人或组织）→ `git init`（目录还不是仓库时）→ `git add -A` / `git commit` → 配置 `origin` → `git push`，返回仓库网页地址。
- **Agent 工具**：`repo_status` 查看状态、`repo_publish` 执行发布、`repo_account` 管理账号，模型可以直接在对话里完成发布。
- **设置页发布表单**：不经过对话，填目录、仓库名和可见性即可发布，支持「预演」查看计划。
- **默认安全**：仓库默认私有；`origin` 已指向其他地址时默认拒绝覆盖；令牌不出现在命令行、`git remote` 或日志中。

## 安装

### 从本地目录安装

1. 打开 **设置 → 插件 → 添加插件**，选择本目录。
2. 在插件列表启用 **代码托管发布**。
3. 如果页面没有立即出现设置页，刷新一次页面或重启 DSH。

### 命令行安装

```bash
dsh plugin --profile desktop add link:/absolute/path/to/dsh-git-publisher
```

> 安装后 Host 半侧注册 `repo_status`、`repo_publish`、`repo_account` 三个工具，浏览器半侧在设置里注册「代码托管发布」页面。

## 连接账号

1. 生成访问令牌：
   - GitHub：Settings → Developer settings → Personal access tokens，勾选 `repo` 权限。
   - AtomGit：头像 → 个人设置 → 访问令牌，新建令牌并授予仓库读写权限。
2. 打开 **设置 → 代码托管发布**。
3. 把令牌粘进对应平台卡片，点「连接」。绑定成功后会显示登录名和「已连接」状态。

令牌保存在 DSH 凭据服务（`dsh-git-publisher/github`、`dsh-git-publisher/atomgit`）。如果当前 profile 没有凭据服务，会降级保存到 `~/.dsh/dsh-git-publisher-secrets.json`（权限 0600），设置页会显示当前存储方式。

## 使用

### 在设置页发布

1. 打开 **设置 → 代码托管发布**。
2. 在「发布仓库」里填写本地目录的绝对路径，可选填仓库名和描述。
3. 点「预演」只查看计划；点「创建并推送」执行发布。
4. 完成后会显示仓库网页地址。

### 在对话里发布

直接对 Agent 说：

> 把这个项目发布到 GitHub，仓库名 my-app，私有仓库。

Agent 会调用 `repo_publish`，默认使用当前会话的工作目录。也可以先预演：

> 先预演一下把当前目录发布到 AtomGit。

等价的工具参数：

```json
{
  "provider": "github",
  "path": "D:/projects/my-app",
  "repo": "my-app",
  "private": true,
  "dryRun": false
}
```

### 发布流程

1. 读取已连接账号的令牌（每次操作重新读取）。
2. 检查目录与 git；不是仓库时执行 `git init -b <branch>`。
3. `git add -A`，有变更时提交（缺少 git 身份时使用插件内置的兜底身份）。
4. 调用平台 API 创建远程仓库；已存在时复用。
5. 配置 `origin`（与目标不同且未传 `force` 时报错）。
6. 用临时 credential store 文件推送，推送结束立即删除临时文件。
7. 返回仓库地址、分支、提交和警告。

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

查看或修改账号连接。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `action` | `status` \| `connect` \| `disconnect` | 操作类型 |
| `provider` | `github` \| `atomgit` | `connect` / `disconnect` 必填 |
| `token` | string | `connect` 使用的令牌 |
| `username` | string | 可选登录名覆盖 |

> 建议在设置页完成绑定。通过 `repo_account connect` 传入的令牌会写入会话日志。

## 配置

插件配置保存在 `~/.dsh/dsh-git-publisher.json`：

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `defaultProvider` | `github` | 默认平台 |
| `defaultPrivate` | `true` | 默认创建私有仓库 |
| `defaultBranch` | `main` | 默认推送分支 |
| `commitMessage` | `chore: publish via DSH` | 自动提交使用的信息 |
| `gitCommand` | `git` | git 可执行文件 |

## 安全说明

- 令牌只保存在 DSH 凭据服务（或 0600 权限的本地降级文件），不写入配置文件、README 或 git 历史。
- 推送使用临时 credential store 文件，令牌不出现在命令行参数、`git remote` 或日志中；推送结束后删除。
- `origin` 已指向其他地址时默认拒绝覆盖，需要显式传 `force: true`。
- 仓库默认私有；设为公开时工具会返回警告。
- 不会自动生成 `.gitignore`，发布前请用「预演」确认文件数量和内容。

## 开发与测试

```bash
npm run check    # node --check index.js && node --check client.js
npm test         # 插件逻辑测试 + 发布流程测试
npm run verify   # 以上全部
```

测试使用临时目录和假令牌，不会访问真实仓库，也不会修改你的账号。

## 目录结构

```
dsh-git-publisher/
├── index.js            # Host 半侧：账号、git、工具、HTTP API
├── client.js           # 浏览器半侧：设置页面板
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
- AtomGit 的组织仓库接口使用 `public` 整数（0 私有 / 1 公开），个人仓库接口使用 `private` 布尔值。

## License

MIT
