/* ============================================================================
 * dsh-git-publisher — Host 半侧
 * ----------------------------------------------------------------------------
 * 让 DSH 连接 GitHub / AtomGit 账号，并把本地目录一键发布为远程仓库：
 *
 *   1) 账号：token 存 DSH credentials（`dsh-git-publisher/<provider>`），
 *      没有凭据服务时降级为 0600 本地文件；绑定前先用平台 API 校验。
 *   2) 发布：创建远程仓库（可选）→ git init（如需）→ add/commit →
 *      配置 origin → push，返回仓库网页地址。
 *   3) 工具：repo_status / repo_publish / repo_account。
 *   4) 浏览器 API：/dsh-git-publisher/* 供设置页（client.js）使用。
 *
 * token 安全：推送时写入临时 credential store 文件，命令里只有文件路径，
 * token 不出现在命令行、git remote 或日志里。
 * ========================================================================== */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'

export const name = 'dsh-git-publisher'
export const inject = ['tools']

const NS = 'dsh-git-publisher'
const ROUTE_BASE = '/dsh-git-publisher'
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const CONFIG_FILE = path.join(DSH_HOME, 'dsh-git-publisher.json')
const SECRET_FILE = path.join(DSH_HOME, 'dsh-git-publisher-secrets.json')
const TMP_DIR = path.join(DSH_HOME, 'dsh-git-publisher', 'tmp')
const NL = String.fromCharCode(10)

const PLUGIN_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
    return String(pkg.version || '0.0.0')
  } catch {
    return '0.0.0'
  }
})()

const PROVIDERS = {
  github: {
    id: 'github',
    label: 'GitHub',
    apiBase: 'https://api.github.com',
    webBase: 'https://github.com',
    gitHost: 'github.com',
    tokenUrl: 'https://github.com/settings/tokens',
    tokenHint: 'Personal access token，建议勾选 repo 权限',
  },
  atomgit: {
    id: 'atomgit',
    label: 'AtomGit',
    apiBase: 'https://api.atomgit.com/api/v5',
    webBase: 'https://atomgit.com',
    gitHost: 'atomgit.com',
    tokenUrl: 'https://docs.gitcode.com/docs/help/home/user_center/security_management/user_pat',
    tokenHint: 'AtomGit 用户访问令牌（access token）',
  },
}

const NPM = {
  id: 'npm',
  label: 'npm',
  registry: 'https://registry.npmjs.org/',
  tokenUrl: 'https://www.npmjs.com/settings/~/tokens',
  tokenHint: 'npm granular access token（需要 publish 权限）',
}

const DEFAULTS = {
  defaultProvider: 'github',
  defaultPrivate: true,
  defaultBranch: 'main',
  commitMessage: 'chore: publish via DSH',
  gitCommand: 'git',
  requestTimeoutMs: 30000,
  fallbackUserName: 'DSH Git Publisher',
  fallbackUserEmail: 'dsh-git-publisher@localhost',
}

/* ── 日志 ─────────────────────────────────────────────────────────────── */

function log(level, message) {
  const line = '[dsh-git-publisher] ' + message
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.info(line)
}

/* ── 配置与密钥 ───────────────────────────────────────────────────────── */

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}

function writeJson(file, value, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + NL, { encoding: 'utf8', mode })
}

function loadConfig() {
  const stored = readJson(CONFIG_FILE)
  const config = { ...DEFAULTS }
  if (stored && typeof stored === 'object') {
    for (const key of Object.keys(DEFAULTS)) {
      if (stored[key] !== undefined) config[key] = stored[key]
    }
  }
  if (!PROVIDERS[config.defaultProvider]) config.defaultProvider = DEFAULTS.defaultProvider
  return config
}

function saveConfig(config) {
  writeJson(CONFIG_FILE, config)
  return config
}

function secretKey(providerId) {
  return NS + '/' + providerId
}

function credentialsService(ctx) {
  try {
    return typeof ctx.get === 'function' ? ctx.get('credentials') : undefined
  } catch {
    return undefined
  }
}

async function readSecret(ctx, providerId) {
  const service = credentialsService(ctx)
  if (service && typeof service.readRecord === 'function') {
    try {
      const record = await service.readRecord(secretKey(providerId))
      if (record && record.kind === 'api-key' && typeof record.key === 'string' && record.key) {
        return {
          token: record.key,
          username: String((record.env && record.env.username) || ''),
          displayName: String((record.env && record.env.name) || ''),
          registry: String((record.env && record.env.registry) || ''),
          source: 'credentials',
        }
      }
      return undefined
    } catch (error) {
      log('warn', '读取 credentials 记录失败，回退到本地文件：' + (error && error.message ? error.message : error))
    }
  }
  const stored = readJson(SECRET_FILE)
  const entry = stored && typeof stored === 'object' ? stored[providerId] : undefined
  if (entry && typeof entry.token === 'string' && entry.token) {
    return {
      token: entry.token,
      username: String(entry.username || ''),
      displayName: String(entry.displayName || ''),
      registry: String(entry.registry || ''),
      source: 'file',
    }
  }
  return undefined
}

async function writeSecret(ctx, providerId, value) {
  const service = credentialsService(ctx)
  if (service && typeof service.modifyRecord === 'function') {
    try {
      await service.modifyRecord(secretKey(providerId), async () => ({
        kind: 'api-key',
        key: value.token,
        env: {
          username: value.username || '',
          name: value.displayName || '',
          registry: value.registry || '',
        },
      }))
      return 'credentials'
    } catch (error) {
      log('warn', '写入 credentials 记录失败，回退到本地文件：' + (error && error.message ? error.message : error))
    }
  }
  const stored = readJson(SECRET_FILE) || {}
  stored[providerId] = {
    token: value.token,
    username: value.username || '',
    displayName: value.displayName || '',
    registry: value.registry || '',
  }
  writeJson(SECRET_FILE, stored, 0o600)
  return 'file'
}

async function removeSecret(ctx, providerId) {
  const service = credentialsService(ctx)
  if (service && typeof service.deleteRecord === 'function') {
    try {
      await service.deleteRecord(secretKey(providerId))
    } catch (error) {
      log('warn', '删除 credentials 记录失败：' + (error && error.message ? error.message : error))
    }
  }
  const stored = readJson(SECRET_FILE)
  if (stored && typeof stored === 'object' && stored[providerId] !== undefined) {
    delete stored[providerId]
    writeJson(SECRET_FILE, stored, 0o600)
  }
}

function secretStoreKind(ctx) {
  const service = credentialsService(ctx)
  return service && typeof service.modifyRecord === 'function' ? 'credentials' : 'file'
}

/* ── 平台 API ─────────────────────────────────────────────────────────── */

async function callApi(provider, options) {
  const method = options.method || 'GET'
  const route = options.route
  const token = options.token
  const url = new URL(provider.apiBase + route)
  if (options.query) {
    for (const key of Object.keys(options.query)) {
      const value = options.query[key]
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
    }
  }
  if (provider.id === 'atomgit' && token) url.searchParams.set('access_token', token)

  const headers = {
    Accept: 'application/json',
    'User-Agent': 'dsh-git-publisher/' + PLUGIN_VERSION,
  }
  if (provider.id === 'github' && token) {
    headers.Authorization = 'Bearer ' + token
    headers['X-GitHub-Api-Version'] = '2022-11-28'
  }
  if (provider.id === 'atomgit' && token) {
    headers['PRIVATE-TOKEN'] = token
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(5000, Number(state.config.requestTimeoutMs) || 30000))
  let response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    })
  } catch (error) {
    throw apiError(provider, method, route, 0, '网络请求失败：' + (error && error.message ? error.message : error))
  } finally {
    clearTimeout(timer)
  }

  const text = await response.text()
  let payload
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = text
  }
  return { ok: response.ok, status: response.status, payload }
}

function apiError(provider, method, route, status, message) {
  const error = new Error(provider.label + ' API ' + method + ' ' + route + ' 失败（HTTP ' + status + '）：' + message)
  error.code = 'API_FAILED'
  error.status = status
  return error
}

function apiMessage(payload, fallback) {
  if (!payload) return fallback
  if (typeof payload === 'string') return payload.slice(0, 400)
  const candidates = [payload.message, payload.error, payload.error_description, payload.msg]
  for (const value of candidates) {
    if (typeof value === 'string' && value) return value.slice(0, 400)
  }
  try {
    return JSON.stringify(payload).slice(0, 400)
  } catch {
    return fallback
  }
}

async function verifyToken(provider, token) {
  const result = await callApi(provider, { route: '/user', token })
  if (!result.ok) {
    const detail = apiMessage(result.payload, 'token 无效或权限不足')
    throw apiError(provider, 'GET', '/user', result.status, detail)
  }
  const user = result.payload || {}
  return {
    username: String(user.login || user.username || user.path || user.name || ''),
    displayName: String(user.name || user.full_name || user.login || ''),
    avatarUrl: String(user.avatar_url || user.avatarUrl || ''),
  }
}

function repoWebUrl(provider, owner, repo) {
  return provider.webBase + '/' + owner + '/' + repo
}

function repoGitUrl(provider, owner, repo) {
  return 'https://' + provider.gitHost + '/' + owner + '/' + repo + '.git'
}

async function createRemoteRepository(provider, token, options) {
  const owner = options.owner
  const selfLogin = options.selfLogin || ''
  const name = options.name
  const description = options.description
  const isPrivate = options.isPrivate
  const useOrg = Boolean(owner && selfLogin && owner.toLowerCase() !== selfLogin.toLowerCase())
  let route
  let body
  if (provider.id === 'github') {
    route = useOrg ? '/orgs/' + encodeURIComponent(owner) + '/repos' : '/user/repos'
    body = {
      name,
      description: description || '',
      private: Boolean(isPrivate),
      auto_init: false,
    }
  } else {
    route = useOrg ? '/orgs/' + encodeURIComponent(owner) + '/repos' : '/user/repos'
    body = {
      name,
      description: description || '',
      auto_init: false,
      default_branch: state.config.defaultBranch || 'main',
      repository_type: 'code',
    }
    if (useOrg) body.public = isPrivate ? 0 : 1
    else body.private = Boolean(isPrivate)
  }

  const result = await callApi(provider, { method: 'POST', route, token, body })
  if (result.ok) {
    const payload = result.payload || {}
    const fullName = String(payload.full_name || payload.fullName || (owner ? owner + '/' + name : ''))
    const ownerName = fullName.includes('/') ? fullName.split('/')[0] : owner
    const repoName = String(payload.path || payload.name || name)
    return {
      created: true,
      existed: false,
      owner: ownerName || owner,
      repo: repoName,
      webUrl: String(payload.html_url || payload.web_url || repoWebUrl(provider, ownerName || owner, repoName)),
      gitUrl: String(payload.clone_url || payload.http_url_to_repo || repoGitUrl(provider, ownerName || owner, repoName)),
      defaultBranch: String(payload.default_branch || state.config.defaultBranch || 'main'),
    }
  }

  const detail = apiMessage(result.payload, '创建仓库失败')
  const lower = detail.toLowerCase()
  const exists = result.status === 422 || result.status === 409 ||
    lower.includes('already exists') || lower.includes('已存在') || lower.includes('name already')
  if (exists) {
    return {
      created: false,
      existed: true,
      owner,
      repo: name,
      webUrl: repoWebUrl(provider, owner, name),
      gitUrl: repoGitUrl(provider, owner, name),
      defaultBranch: state.config.defaultBranch || 'main',
    }
  }
  throw apiError(provider, 'POST', route, result.status, detail)
}

/* ── 进程与 git ───────────────────────────────────────────────────────── */

function runProcess(command, args, options) {
  const settings = options || {}
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(command, args, {
        cwd: settings.cwd,
        env: { ...process.env, ...(settings.env || {}) },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({ code: -1, stdout: '', stderr: String(error && error.message ? error.message : error) })
      return
    }

    let stdout = ''
    let stderr = ''
    let settled = false
    let timer
    const finish = (code) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve({ code, stdout, stderr })
    }
    if (settings.timeoutMs) {
      timer = setTimeout(() => {
        try { child.kill() } catch { /* ignore */ }
        stderr += NL + '（命令超时，已终止）'
      }, settings.timeoutMs)
    }

    child.stdout.on('data', (chunk) => {
      if (stdout.length < 400000) stdout += String(chunk)
    })
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 400000) stderr += String(chunk)
    })
    child.on('error', (error) => {
      stderr += String(error && error.message ? error.message : error)
      finish(-1)
    })
    child.on('close', (code) => finish(code === null ? -1 : code))
  })
}

function tail(text, limit) {
  const max = limit || 1200
  const value = String(text || '').trim()
  if (value.length <= max) return value
  return '…' + value.slice(-max)
}

function gitError(action, result) {
  const detail = tail((result && (result.stderr || result.stdout)) || '')
  const error = new Error(action + (detail ? '：' + detail : '（退出码 ' + (result && result.code) + '）'))
  error.code = 'GIT_FAILED'
  return error
}

async function git(cwd, args, options) {
  const settings = options || {}
  const result = await runProcess(state.config.gitCommand || 'git', args, {
    cwd,
    env: settings.env,
    timeoutMs: settings.timeoutMs || 120000,
  })
  if (settings.check && result.code !== 0) throw gitError('git ' + args.join(' ') + ' 失败', result)
  return result
}

async function gitVersion() {
  const result = await git(process.cwd(), ['--version'], { timeoutMs: 10000 })
  return result.code === 0 ? result.stdout.trim() : ''
}

async function gitIdentity(cwd) {
  const name = await git(cwd, ['config', 'user.name'])
  const email = await git(cwd, ['config', 'user.email'])
  return {
    name: name.code === 0 ? name.stdout.trim() : '',
    email: email.code === 0 ? email.stdout.trim() : '',
  }
}

function countFiles(dir, limit) {
  const max = limit || 20000
  let count = 0
  const walk = (current) => {
    if (count >= max) return
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (count >= max) return
      if (entry.name === '.git') continue
      if (entry.isDirectory()) walk(path.join(current, entry.name))
      else if (entry.isFile()) count += 1
    }
  }
  walk(dir)
  return count
}

function splitLines(text) {
  return String(text || '').split(NL).map((line) => line.trim()).filter(Boolean)
}

async function inspectDirectory(dir) {
  const isRepo = (await git(dir, ['rev-parse', '--is-inside-work-tree'], { timeoutMs: 15000 })).code === 0
  const info = {
    isRepo,
    branch: '',
    hasCommit: false,
    remote: '',
    dirty: false,
    changedFiles: 0,
    files: isRepo ? 0 : countFiles(dir),
  }
  if (!isRepo) return info

  const branch = await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'], { timeoutMs: 15000 })
  if (branch.code === 0) info.branch = branch.stdout.trim()
  info.hasCommit = (await git(dir, ['rev-parse', '--verify', 'HEAD'], { timeoutMs: 15000 })).code === 0
  const remote = await git(dir, ['remote', 'get-url', 'origin'], { timeoutMs: 15000 })
  if (remote.code === 0) info.remote = remote.stdout.trim()
  const status = await git(dir, ['status', '--porcelain'], { timeoutMs: 30000 })
  if (status.code === 0) {
    const lines = splitLines(status.stdout)
    info.dirty = lines.length > 0
    info.changedFiles = lines.length
  }
  return info
}

function normalizeRepoName(value, fallback) {
  const raw = String(value || fallback || '').trim()
  const cleaned = raw
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 90)
  return cleaned || 'dsh-repo-' + Date.now().toString(36)
}

function writeCredentialStore(provider, username, token) {
  fs.mkdirSync(TMP_DIR, { recursive: true })
  const file = path.join(TMP_DIR, 'cred-' + randomBytes(8).toString('hex'))
  const user = encodeURIComponent(username || 'x-access-token')
  const pass = encodeURIComponent(token)
  fs.writeFileSync(file, 'https://' + user + ':' + pass + '@' + provider.gitHost + NL, { encoding: 'utf8', mode: 0o600 })
  return file
}

function removeFileQuietly(file) {
  try {
    fs.rmSync(file, { force: true })
  } catch {
    /* ignore */
  }
}

/* ── 发布编排 ─────────────────────────────────────────────────────────── */

async function publishRepository(ctx, request) {
  const providerId = String(request.provider || state.config.defaultProvider)
  const provider = PROVIDERS[providerId]
  if (!provider) throw new Error('不支持的平台：' + providerId + '（可选 github / atomgit）')

  const secret = await readSecret(ctx, providerId)
  if (!secret || !secret.token) {
    throw new Error('尚未连接 ' + provider.label + ' 账号。请先在「设置 → 代码托管发布」绑定 token，或调用 repo_account 的 connect 动作。')
  }

  const dirInput = String(request.path || '').trim()
  if (!dirInput) throw new Error('缺少本地目录路径（path）。')
  const dir = path.resolve(dirInput)
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error('目录不存在或不是文件夹：' + dir)
  }

  const repoName = normalizeRepoName(request.repo, path.basename(dir))
  const ownerInput = String(request.owner || '').trim()
  const owner = ownerInput || secret.username
  if (!owner) throw new Error('无法确定仓库所属账号：token 对应的登录名为空，请显式提供 owner。')

  const branch = String(request.branch || state.config.defaultBranch || 'main').trim() || 'main'
  const commitMessage = String(request.commitMessage || state.config.commitMessage || 'chore: publish via DSH').trim()
  const isPrivate = request.private === undefined ? Boolean(state.config.defaultPrivate) : Boolean(request.private)
  const dryRun = Boolean(request.dryRun)
  const skipCreate = Boolean(request.skipCreate)
  const force = Boolean(request.force)

  const version = await gitVersion()
  if (!version) throw new Error('找不到 git 命令（' + (state.config.gitCommand || 'git') + '）。请先安装 Git 并确保它在 PATH 中。')

  const before = await inspectDirectory(dir)
  const plan = {
    provider: providerId,
    providerLabel: provider.label,
    directory: dir,
    owner,
    repository: owner + '/' + repoName,
    branch,
    private: isPrivate,
    willInit: !before.isRepo,
    willCommit: before.isRepo ? before.dirty : before.files > 0,
    willCreateRemote: !skipCreate,
    willPush: true,
  }

  if (dryRun) {
    return {
      dryRun: true,
      plan,
      gitVersion: version,
      webUrl: repoWebUrl(provider, owner, repoName),
      gitUrl: repoGitUrl(provider, owner, repoName),
      warnings: buildWarnings(before, plan),
    }
  }

  const steps = []
  if (!before.isRepo) {
    const initArgs = ['init']
    if (branch && branch !== 'master') initArgs.push('-b', branch)
    const init = await git(dir, initArgs, { check: false })
    if (init.code !== 0) throw gitError('git init 失败', init)
    steps.push('git init（分支 ' + branch + '）')
  }

  const afterInit = await inspectDirectory(dir)
  const commit = { committed: false, hasCommit: afterInit.hasCommit, sha: '' }
  if (afterInit.dirty || !afterInit.hasCommit) {
    const status = await git(dir, ['status', '--porcelain'], { timeoutMs: 30000 })
    const changes = splitLines(status.stdout)
    if (changes.length > 0) {
      await git(dir, ['add', '-A'], { check: true, timeoutMs: 180000 })
      const identity = await gitIdentity(dir)
      const commitArgs = []
      if (!identity.name) commitArgs.push('-c', 'user.name=' + (state.config.fallbackUserName || 'DSH Git Publisher'))
      if (!identity.email) commitArgs.push('-c', 'user.email=' + (state.config.fallbackUserEmail || 'dsh-git-publisher@localhost'))
      commitArgs.push('commit', '-m', commitMessage)
      const result = await git(dir, commitArgs, { timeoutMs: 180000 })
      if (result.code !== 0) {
        const staged = await git(dir, ['diff', '--cached', '--quiet'])
        if (staged.code !== 0) throw gitError('git commit 失败', result)
      } else {
        commit.committed = true
        const sha = await git(dir, ['rev-parse', 'HEAD'])
        commit.sha = sha.code === 0 ? sha.stdout.trim() : ''
        steps.push('git commit（' + changes.length + ' 个文件变更）')
      }
    }
  }

  const hasCommit = (await git(dir, ['rev-parse', '--verify', 'HEAD'], { timeoutMs: 15000 })).code === 0
  if (!hasCommit) {
    throw new Error('目录里没有可提交的内容，无法推送：' + dir)
  }

  let remoteInfo
  if (skipCreate) {
    remoteInfo = {
      created: false,
      existed: true,
      owner,
      repo: repoName,
      webUrl: repoWebUrl(provider, owner, repoName),
      gitUrl: repoGitUrl(provider, owner, repoName),
      defaultBranch: branch,
    }
  } else {
    remoteInfo = await createRemoteRepository(provider, secret.token, {
      owner,
      selfLogin: secret.username,
      name: repoName,
      description: request.description,
      isPrivate,
    })
    steps.push(remoteInfo.created ? '创建远程仓库' : '复用已有远程仓库')
  }

  const remoteUrl = remoteInfo.gitUrl || repoGitUrl(provider, owner, repoName)
  const currentRemote = await git(dir, ['remote', 'get-url', 'origin'], { timeoutMs: 15000 })
  if (currentRemote.code === 0) {
    const existing = currentRemote.stdout.trim()
    if (existing !== remoteUrl) {
      if (!force) {
        throw new Error('origin 已指向 ' + existing + '，与目标 ' + remoteUrl + ' 不同。确认要覆盖时传 force: true。')
      }
      await git(dir, ['remote', 'set-url', 'origin', remoteUrl], { check: true })
      steps.push('更新 origin')
    }
  } else {
    await git(dir, ['remote', 'add', 'origin', remoteUrl], { check: true })
    steps.push('添加 origin')
  }

  const credentialFile = writeCredentialStore(provider, secret.username || owner, secret.token)
  try {
    const push = await git(dir, [
      '-c', 'credential.helper=',
      '-c', 'credential.helper=store --file="' + credentialFile + '"',
      'push', '-u', 'origin', branch,
    ], {
      timeoutMs: 300000,
      env: { GIT_TERMINAL_PROMPT: '0' },
    })
    if (push.code !== 0) {
      const detail = tail(push.stderr || push.stdout)
      throw new Error('推送失败（' + provider.label + '）：' + detail + NL +
        '提示：确认 token 有写权限；若远程仓库已存在但为空，请检查分支名是否为 ' + branch + '。')
    }
    steps.push('git push origin ' + branch)
  } finally {
    removeFileQuietly(credentialFile)
  }

  const after = await inspectDirectory(dir)
  return {
    dryRun: false,
    provider: providerId,
    providerLabel: provider.label,
    directory: dir,
    owner: remoteInfo.owner || owner,
    repository: (remoteInfo.owner || owner) + '/' + (remoteInfo.repo || repoName),
    webUrl: remoteInfo.webUrl || repoWebUrl(provider, owner, repoName),
    gitUrl: remoteUrl,
    branch,
    private: isPrivate,
    createdRemote: Boolean(remoteInfo.created),
    existedRemote: Boolean(remoteInfo.existed),
    commit: commit.sha,
    committed: commit.committed,
    steps,
    gitVersion: version,
    remainingChanges: after.changedFiles,
    warnings: buildWarnings(before, plan),
  }
}

function buildWarnings(before, plan) {
  const warnings = []
  const files = before.isRepo ? before.changedFiles : before.files
  if (files > 2000) {
    warnings.push('本次涉及 ' + files + ' 个文件，请确认没有把依赖目录、构建产物或大文件推上去。')
  }
  if (before.isRepo && !before.hasCommit) {
    warnings.push('该目录还没有任何提交，将创建首个提交。')
  }
  if (!plan.private) {
    warnings.push('仓库将设为公开，任何拿到地址的人都能看到代码。')
  }
  return warnings
}

/* ── 目录解析 ─────────────────────────────────────────────────────────── */

function resolveDirectory(ctx, exec, requested) {
  const value = String(requested || '').trim()
  if (value) return path.resolve(value)
  try {
    const workingDirectory = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : undefined
    const session = exec && exec.agent ? exec.agent.session : undefined
    if (workingDirectory && session && typeof workingDirectory.get === 'function') {
      const dir = workingDirectory.get(session)
      if (dir) return dir
    }
  } catch {
    /* ignore */
  }
  return process.cwd()
}

/* ── 状态 ─────────────────────────────────────────────────────────────── */

async function accountState(ctx, providerId) {
  const provider = PROVIDERS[providerId]
  const secret = await readSecret(ctx, providerId)
  return {
    id: provider.id,
    label: provider.label,
    connected: Boolean(secret && secret.token),
    username: (secret && secret.username) || '',
    displayName: (secret && secret.displayName) || '',
    source: (secret && secret.source) || '',
    tokenUrl: provider.tokenUrl,
    tokenHint: provider.tokenHint,
  }
}

async function allAccountStates(ctx) {
  const states = []
  for (const providerId of Object.keys(PROVIDERS)) states.push(await accountState(ctx, providerId))
  return states
}

/* ── 工具 ─────────────────────────────────────────────────────────────── */

/* ── npm 发布 ─────────────────────────────────────────────────────────── */

function normalizeRegistry(value) {
  const raw = String(value || NPM.registry).trim()
  return raw.endsWith('/') ? raw : raw + '/'
}

function registryHost(registry) {
  try {
    return new URL(registry).host
  } catch {
    return 'registry.npmjs.org'
  }
}

async function verifyNpmToken(token, registry) {
  const url = new URL('/-/whoami', registry)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(5000, Number(state.config.requestTimeoutMs) || 30000))
  let response
  try {
    response = await fetch(url, {
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        'User-Agent': 'dsh-git-publisher/' + PLUGIN_VERSION,
      },
      signal: controller.signal,
    })
  } catch (error) {
    throw new Error('npm registry 请求失败：' + (error && error.message ? error.message : error))
  } finally {
    clearTimeout(timer)
  }
  const text = await response.text()
  let payload
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = text
  }
  if (!response.ok) {
    const detail = typeof payload === 'string' ? payload : (payload && payload.message) || 'token 无效'
    throw new Error('npm 令牌校验失败（HTTP ' + response.status + '）：' + String(detail).slice(0, 300))
  }
  return {
    username: String((payload && payload.username) || ''),
    registry,
  }
}

async function npmAccountState(ctx) {
  const secret = await readSecret(ctx, 'npm')
  return {
    id: NPM.id,
    label: NPM.label,
    connected: Boolean(secret && secret.token),
    username: (secret && secret.username) || '',
    registry: (secret && secret.registry) || NPM.registry,
    source: (secret && secret.source) || '',
    tokenUrl: NPM.tokenUrl,
    tokenHint: NPM.tokenHint,
  }
}

function writeNpmrc(registry, token) {
  fs.mkdirSync(TMP_DIR, { recursive: true })
  const file = path.join(TMP_DIR, 'npmrc-' + randomBytes(8).toString('hex'))
  const host = registryHost(registry)
  const lines = [
    'registry=' + registry,
    '//' + host + '/:_authToken=' + token,
    'always-auth=true',
  ]
  fs.writeFileSync(file, lines.join(NL) + NL, { encoding: 'utf8', mode: 0o600 })
  return file
}

function readPackageJson(dir) {
  const file = path.join(dir, 'package.json')
  if (!fs.existsSync(file)) throw new Error('目录里没有 package.json，无法发布 npm 包：' + dir)
  let pkg
  try {
    pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error('package.json 解析失败：' + (error && error.message ? error.message : error))
  }
  return pkg
}

async function npmPublish(ctx, request) {
  const secret = await readSecret(ctx, 'npm')
  if (!secret || !secret.token) {
    throw new Error('尚未连接 npm 账号。请先在「设置 → 代码托管发布」绑定 npm 令牌，或调用 npm_account 的 connect 动作。')
  }
  const dirInput = String(request.path || '').trim()
  if (!dirInput) throw new Error('缺少本地目录路径（path）。')
  const dir = path.resolve(dirInput)
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error('目录不存在或不是文件夹：' + dir)
  }

  const pkg = readPackageJson(dir)
  if (pkg.private === true) {
    throw new Error('package.json 的 private 为 true，npm 会拒绝发布。请先移除 "private": true 或改为 false。')
  }
  const name = String(pkg.name || '').trim()
  const version = String(pkg.version || '').trim()
  if (!name) throw new Error('package.json 缺少 name 字段。')
  if (!version) throw new Error('package.json 缺少 version 字段。')

  const registry = normalizeRegistry(request.registry || secret.registry)
  const tag = String(request.tag || 'latest').trim() || 'latest'
  const access = String(request.access || 'public').trim() === 'restricted' ? 'restricted' : 'public'
  const dryRun = Boolean(request.dryRun)

  const npmVersion = await runProcess('npm', ['--version'], { timeoutMs: 15000 })
  if (npmVersion.code !== 0) {
    throw new Error('找不到 npm 命令。请先安装 Node.js / npm 并确保它在 PATH 中。')
  }

  const npmrc = writeNpmrc(registry, secret.token)
  const steps = []
  try {
    const args = ['publish', '--userconfig', npmrc, '--tag', tag, '--access', access, '--no-fund', '--no-audit']
    if (dryRun) args.push('--dry-run')
    const result = await runProcess('npm', args, {
      cwd: dir,
      timeoutMs: 600000,
      env: { npm_config_yes: 'true', npm_config_loglevel: 'warn' },
    })
    if (result.code !== 0) {
      const detail = tail(result.stderr || result.stdout)
      throw new Error('npm publish 失败：' + detail + NL + '提示：确认令牌有 publish 权限、包名未被占用、版本号未发布过。')
    }
    steps.push('npm publish ' + name + '@' + version + (dryRun ? '（dry-run）' : ''))
    const publicRegistry = registryHost(registry) === 'registry.npmjs.org'
    return {
      dryRun,
      registry,
      name,
      version,
      tag,
      access,
      npmVersion: npmVersion.stdout.trim(),
      steps,
      packageUrl: publicRegistry
        ? 'https://www.npmjs.com/package/' + name + '/v/' + version
        : registry + name,
      output: tail(result.stdout, 600),
    }
  } finally {
    removeFileQuietly(npmrc)
  }
}

const state = {
  config: DEFAULTS,
  toolStatus: { registered: [], failed: [] },
}

function contentText(text) {
  return [{ type: 'text', text }]
}

function registerTools(ctx) {
  const definitions = []

  definitions.push({
    name: 'repo_status',
    description:
      'Show Git publisher account connections (GitHub / AtomGit) and the git state of a local folder: whether it is a repository, current branch, origin remote, pending changes. Use it before repo_publish.',
    parameters: {
      type: 'object',
      properties: {
        provider: {
          type: 'string',
          enum: ['github', 'atomgit'],
          description: 'Only report this hosting provider; omit to report both.',
        },
        path: {
          type: 'string',
          description: 'Absolute folder path to inspect; omit to use the current session working directory.',
        },
      },
      required: [],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => {
        const lines = []
        for (const account of value.accounts || []) {
          lines.push(account.label + '：' + (account.connected ? '已连接 ' + (account.username || '(未知账号)') : '未连接'))
        }
        lines.push('目录：' + value.directory)
        lines.push('git 仓库：' + (value.git && value.git.isRepo ? '是' : '否') + (value.git && value.git.branch ? '，分支 ' + value.git.branch : ''))
        if (value.git && value.git.remote) lines.push('origin：' + value.git.remote)
        if (value.git && value.git.isRepo) {
          lines.push('未提交变更：' + (value.git.changedFiles || 0) + ' 个文件')
        } else {
          lines.push('目录内文件：' + ((value.git && value.git.files) || 0) + ' 个')
        }
        lines.push('git 版本：' + (value.gitVersion || '未找到 git'))
        return contentText(lines.join(NL))
      },
    },
    timeoutMs: 60000,
    isConcurrencySafe: () => true,
    presentCall: (args) => ({ card: 'generic', title: 'repo_status', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const wanted = String((args && args.provider) || '').trim()
      const accounts = []
      for (const providerId of Object.keys(PROVIDERS)) {
        if (wanted && wanted !== providerId) continue
        accounts.push(await accountState(ctx, providerId))
      }
      const dir = resolveDirectory(ctx, exec, args && args.path)
      const gitInfo = await inspectDirectory(dir)
      return {
        accounts,
        directory: dir,
        git: gitInfo,
        gitVersion: await gitVersion(),
        config: {
          defaultProvider: state.config.defaultProvider,
          defaultPrivate: Boolean(state.config.defaultPrivate),
          defaultBranch: state.config.defaultBranch,
        },
      }
    },
  })

  definitions.push({
    name: 'repo_publish',
    description:
      'Publish a local folder to GitHub or AtomGit in one step: create the remote repository (optional), initialize git when needed, commit pending changes, set origin, and push. Returns the repository web URL. Use dryRun first to preview. Requires a connected account (Settings > 代码托管发布).',
    parameters: {
      type: 'object',
      properties: {
        provider: {
          type: 'string',
          enum: ['github', 'atomgit'],
          description: 'Hosting provider; defaults to the plugin setting.',
        },
        path: {
          type: 'string',
          description: 'Absolute local folder path; defaults to the current session working directory.',
        },
        repo: {
          type: 'string',
          description: 'Remote repository name; defaults to the folder name.',
        },
        owner: {
          type: 'string',
          description: 'User or organization that owns the repository; defaults to the connected account login.',
        },
        description: {
          type: 'string',
          description: 'Repository description shown on the hosting page.',
        },
        private: {
          type: 'boolean',
          description: 'Create the repository as private (default follows the plugin setting).',
        },
        branch: {
          type: 'string',
          description: 'Branch to push; defaults to the plugin setting (main).',
        },
        commitMessage: {
          type: 'string',
          description: 'Commit message used when pending changes are committed.',
        },
        skipCreate: {
          type: 'boolean',
          description: 'Do not call the hosting API; push to an existing remote repository.',
        },
        force: {
          type: 'boolean',
          description: 'Allow replacing an existing origin remote that points elsewhere.',
        },
        dryRun: {
          type: 'boolean',
          description: 'Only report what would happen; changes nothing.',
        },
      },
      required: [],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => {
        if (value.dryRun) {
          const plan = value.plan || {}
          const lines = [
            '预演（未做任何修改）：',
            '平台：' + plan.providerLabel,
            '目录：' + plan.directory,
            '仓库：' + plan.repository,
            '分支：' + plan.branch,
            '将初始化 git：' + (plan.willInit ? '是' : '否'),
            '将提交变更：' + (plan.willCommit ? '是' : '否'),
            '将创建远程仓库：' + (plan.willCreateRemote ? '是' : '否'),
            '目标地址：' + value.webUrl,
          ]
          for (const warning of value.warnings || []) lines.push('⚠ ' + warning)
          return contentText(lines.join(NL))
        }
        const lines = [
          '已发布到 ' + value.providerLabel + '：' + value.repository,
          '仓库地址：' + value.webUrl,
          'git 地址：' + value.gitUrl,
          '分支：' + value.branch,
        ]
        if (value.commit) lines.push('提交：' + value.commit.slice(0, 12))
        if (value.steps && value.steps.length) lines.push('步骤：' + value.steps.join(' → '))
        for (const warning of value.warnings || []) lines.push('⚠ ' + warning)
        return contentText(lines.join(NL))
      },
    },
    timeoutMs: 360000,
    isConcurrencySafe: () => false,
    presentCall: (args) => ({ card: 'generic', title: 'repo_publish', kind: 'write', rawInput: args }),
    async execute(args, exec) {
      const request = { ...(args || {}) }
      if (!request.path) request.path = resolveDirectory(ctx, exec, undefined)
      return publishRepository(ctx, request)
    },
  })

  definitions.push({
    name: 'repo_account',
    description:
      'Inspect or change Git publisher account connections. action=status reports both providers; action=disconnect removes a stored token; action=connect validates and stores a token, but prefer binding in Settings > 代码托管发布 because a token passed here is recorded in the conversation log.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'connect', 'disconnect'],
          description: 'Operation to perform.',
        },
        provider: {
          type: 'string',
          enum: ['github', 'atomgit'],
          description: 'Hosting provider for connect or disconnect.',
        },
        token: {
          type: 'string',
          description: 'Access token for action=connect. It will be stored in the credential store, and the call itself is logged.',
        },
        username: {
          type: 'string',
          description: 'Optional login name override; normally derived from the token.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => {
        const lines = (value.accounts || []).map((account) =>
          account.label + '：' + (account.connected ? '已连接 ' + (account.username || '(未知账号)') : '未连接'))
        if (value.warning) lines.push('⚠ ' + value.warning)
        return contentText(lines.join(NL) || '（无账号信息）')
      },
    },
    timeoutMs: 60000,
    isConcurrencySafe: () => false,
    presentCall: (args) => ({ card: 'generic', title: 'repo_account', kind: 'write', rawInput: args }),
    async execute(args) {
      const action = String((args && args.action) || 'status')
      const providerId = String((args && args.provider) || '').trim()
      if (action === 'status') {
        return { accounts: await allAccountStates(ctx), store: secretStoreKind(ctx) }
      }
      if (!PROVIDERS[providerId]) throw new Error('action=' + action + ' 需要 provider（github 或 atomgit）。')
      if (action === 'disconnect') {
        await removeSecret(ctx, providerId)
        return { accounts: await allAccountStates(ctx), warning: '已断开 ' + PROVIDERS[providerId].label + ' 账号。' }
      }
      if (action === 'connect') {
        const token = String((args && args.token) || '').trim()
        if (!token) throw new Error('action=connect 需要 token。')
        const profile = await verifyToken(PROVIDERS[providerId], token)
        const username = String((args && args.username) || profile.username || '').trim()
        if (!username) throw new Error('无法从 token 解析登录名，请显式提供 username。')
        await writeSecret(ctx, providerId, { token, username, displayName: profile.displayName })
        return {
          accounts: await allAccountStates(ctx),
          warning: 'token 已保存。本次工具调用的参数已写入会话日志；下次建议在「设置 → 代码托管发布」绑定。',
        }
      }
      throw new Error('不支持的 action：' + action)
    },
  })

  definitions.push({
    name: 'npm_status',
    description:
      'Show the npm publisher connection and the package.json metadata of a local package: name, version, private flag, registry. Use it before npm_publish.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Absolute package directory; omit to use the current session working directory.',
        },
      },
      required: [],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => {
        const lines = []
        const account = value.account || {}
        lines.push('npm：' + (account.connected ? '已连接 ' + (account.username || '(未知账号)') : '未连接'))
        lines.push('registry：' + (account.registry || NPM.registry))
        if (value.package) {
          lines.push('包：' + value.package.name + '@' + value.package.version)
          lines.push('private：' + (value.package.private ? '是（无法发布）' : '否'))
        } else {
          lines.push('目录：' + value.directory + '（没有 package.json）')
        }
        return contentText(lines.join(NL))
      },
    },
    timeoutMs: 60000,
    isConcurrencySafe: () => true,
    presentCall: (args) => ({ card: 'generic', title: 'npm_status', kind: 'read', rawInput: args }),
    async execute(args, exec) {
      const dir = resolveDirectory(ctx, exec, args && args.path)
      const account = await npmAccountState(ctx)
      let pkg = null
      try {
        const parsed = readPackageJson(dir)
        pkg = {
          name: String(parsed.name || ''),
          version: String(parsed.version || ''),
          private: parsed.private === true,
        }
      } catch {
        pkg = null
      }
      return { account, directory: dir, package: pkg }
    },
  })

  definitions.push({
    name: 'npm_publish',
    description:
      'Publish a local package to the npm registry: checks package.json, writes a temporary npmrc with the stored token, runs npm publish, and removes the temporary file. Use dryRun first. Requires a connected npm token (Settings > 代码托管发布).',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Absolute package directory; defaults to the current session working directory.',
        },
        tag: {
          type: 'string',
          description: 'Distribution tag; defaults to latest.',
        },
        access: {
          type: 'string',
          enum: ['public', 'restricted'],
          description: 'Package access; defaults to public.',
        },
        registry: {
          type: 'string',
          description: 'Override the npm registry URL.',
        },
        dryRun: {
          type: 'boolean',
          description: 'Run npm publish --dry-run; nothing is published.',
        },
      },
      required: [],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => {
        const lines = [
          (value.dryRun ? 'npm 预演：' : '已发布到 npm：') + value.name + '@' + value.version,
          'registry：' + value.registry,
          'tag：' + value.tag + ' · access：' + value.access,
          '包地址：' + value.packageUrl,
        ]
        if (value.steps && value.steps.length) lines.push('步骤：' + value.steps.join(' → '))
        return contentText(lines.join(NL))
      },
    },
    timeoutMs: 660000,
    isConcurrencySafe: () => false,
    presentCall: (args) => ({ card: 'generic', title: 'npm_publish', kind: 'write', rawInput: args }),
    async execute(args, exec) {
      const request = { ...(args || {}) }
      if (!request.path) request.path = resolveDirectory(ctx, exec, undefined)
      return npmPublish(ctx, request)
    },
  })

  definitions.push({
    name: 'npm_account',
    description:
      'Inspect or change the npm publisher connection. action=status reports the binding; action=disconnect removes the stored token; action=connect validates and stores a token, but prefer binding in Settings > 代码托管发布 because a token passed here is recorded in the conversation log.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'connect', 'disconnect'],
          description: 'Operation to perform.',
        },
        token: {
          type: 'string',
          description: 'npm access token for action=connect.',
        },
        registry: {
          type: 'string',
          description: 'Registry URL; defaults to https://registry.npmjs.org/.',
        },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => {
        const account = value.account || {}
        const lines = [
          'npm：' + (account.connected ? '已连接 ' + (account.username || '(未知账号)') : '未连接'),
          'registry：' + (account.registry || ''),
        ]
        if (value.warning) lines.push('⚠ ' + value.warning)
        return contentText(lines.join(NL))
      },
    },
    timeoutMs: 60000,
    isConcurrencySafe: () => false,
    presentCall: (args) => ({ card: 'generic', title: 'npm_account', kind: 'write', rawInput: args }),
    async execute(args) {
      const action = String((args && args.action) || 'status')
      if (action === 'status') {
        return { account: await npmAccountState(ctx), store: secretStoreKind(ctx) }
      }
      if (action === 'disconnect') {
        await removeSecret(ctx, 'npm')
        return { account: await npmAccountState(ctx), warning: '已断开 npm 账号。' }
      }
      if (action === 'connect') {
        const token = String((args && args.token) || '').trim()
        if (!token) throw new Error('action=connect 需要 token。')
        const registry = normalizeRegistry((args && args.registry) || NPM.registry)
        const profile = await verifyNpmToken(token, registry)
        await writeSecret(ctx, 'npm', {
          token,
          username: profile.username,
          displayName: profile.username,
          registry,
        })
        return {
          account: await npmAccountState(ctx),
          warning: 'token 已保存。本次工具调用的参数已写入会话日志；下次建议在「设置 → 代码托管发布」绑定。',
        }
      }
      throw new Error('不支持的 action：' + action)
    },
  })

  for (const definition of definitions) {
    try {
      ctx.tools.register(definition)
      state.toolStatus.registered.push(definition.name)
    } catch (error) {
      state.toolStatus.failed.push({ name: definition.name, error: String(error && error.message ? error.message : error) })
      log('warn', '注册工具 ' + definition.name + ' 失败：' + (error && error.message ? error.message : error))
    }
  }
}

/* ── 浏览器 API ───────────────────────────────────────────────────────── */

function registerRoutes(ctx) {
  const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : undefined
  if (!webServer || typeof webServer.register !== 'function') {
    log('warn', 'webServer 不可用，设置页 API 未注册')
    return
  }

  const disposers = []

  const rejected = (req, res) => {
    try {
      const connection = typeof ctx.get === 'function' ? ctx.get('connection') : undefined
      if (!connection || typeof connection.requestRejection !== 'function') return false
      const code = connection.requestRejection(req)
      if (code === undefined || code === null || code === false) return false
      res.statusCode = typeof code === 'number' ? code : 403
      res.end()
      return true
    } catch {
      return false
    }
  }

  const sendJson = (res, code, payload) => {
    const body = Buffer.from(JSON.stringify(payload), 'utf8')
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': String(body.length),
    })
    res.end(body)
  }

  const readBody = (req, limit) =>
    new Promise((resolve) => {
      let size = 0
      const chunks = []
      const max = limit || 256 * 1024
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > max) {
          req.destroy()
          resolve('')
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      req.on('error', () => resolve(''))
    })

  const route = (kind, routePath, handler) => {
    const wrapped = {
      kind,
      path: ROUTE_BASE + routePath,
      handler: async (req, res) => {
        if (rejected(req, res)) return
        try {
          await handler(req, res)
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error && error.message ? error.message : error), code: (error && error.code) || '' })
        }
      },
    }
    disposers.push(webServer.register(wrapped))
  }

  const statePayload = async () => ({
    providers: await allAccountStates(ctx),
    npm: await npmAccountState(ctx),
    config: state.config,
    defaults: DEFAULTS,
    store: secretStoreKind(ctx),
    gitVersion: await gitVersion(),
    plugin: { name: NS, version: PLUGIN_VERSION },
    toolStatus: state.toolStatus,
  })

  route('exact', '/state', async (req, res) => {
    sendJson(res, 200, { ok: true, data: await statePayload() })
  })

  route('exact', '/connect', async (req, res) => {
    if ((req.method || 'GET').toUpperCase() !== 'POST') {
      sendJson(res, 405, { ok: false, error: '请使用 POST' })
      return
    }
    const body = JSON.parse((await readBody(req)) || '{}')
    const providerId = String(body.provider || '')
    const provider = PROVIDERS[providerId]
    if (!provider) {
      sendJson(res, 400, { ok: false, error: 'provider 必须是 github 或 atomgit' })
      return
    }
    const token = String(body.token || '').trim()
    if (!token) {
      sendJson(res, 400, { ok: false, error: '请填写访问令牌' })
      return
    }
    const profile = await verifyToken(provider, token)
    const username = String(body.username || profile.username || '').trim()
    if (!username) {
      sendJson(res, 400, { ok: false, error: '无法从令牌解析登录名，请填写用户名' })
      return
    }
    await writeSecret(ctx, providerId, { token, username, displayName: profile.displayName })
    sendJson(res, 200, { ok: true, data: await statePayload() })
  })

  route('exact', '/disconnect', async (req, res) => {
    if ((req.method || 'GET').toUpperCase() !== 'POST') {
      sendJson(res, 405, { ok: false, error: '请使用 POST' })
      return
    }
    const body = JSON.parse((await readBody(req)) || '{}')
    const providerId = String(body.provider || '')
    if (!PROVIDERS[providerId]) {
      sendJson(res, 400, { ok: false, error: 'provider 必须是 github 或 atomgit' })
      return
    }
    await removeSecret(ctx, providerId)
    sendJson(res, 200, { ok: true, data: await statePayload() })
  })

  route('exact', '/settings', async (req, res) => {
    if ((req.method || 'GET').toUpperCase() === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}')
      const patch = body && typeof body.patch === 'object' && body.patch ? body.patch : body
      const next = { ...state.config }
      if (patch.defaultProvider !== undefined) {
        const value = String(patch.defaultProvider)
        if (!PROVIDERS[value]) {
          sendJson(res, 400, { ok: false, error: 'defaultProvider 必须是 github 或 atomgit' })
          return
        }
        next.defaultProvider = value
      }
      if (patch.defaultPrivate !== undefined) next.defaultPrivate = Boolean(patch.defaultPrivate)
      if (patch.defaultBranch !== undefined) next.defaultBranch = String(patch.defaultBranch || 'main')
      if (patch.commitMessage !== undefined) next.commitMessage = String(patch.commitMessage || DEFAULTS.commitMessage)
      state.config = saveConfig(next)
    }
    sendJson(res, 200, { ok: true, data: await statePayload() })
  })

  route('exact', '/publish', async (req, res) => {
    if ((req.method || 'GET').toUpperCase() !== 'POST') {
      sendJson(res, 405, { ok: false, error: '请使用 POST' })
      return
    }
    const body = JSON.parse((await readBody(req)) || '{}')
    const result = await publishRepository(ctx, body)
    sendJson(res, 200, { ok: true, data: result })
  })

  route('exact', '/npm/connect', async (req, res) => {
    if ((req.method || 'GET').toUpperCase() !== 'POST') {
      sendJson(res, 405, { ok: false, error: '请使用 POST' })
      return
    }
    const body = JSON.parse((await readBody(req)) || '{}')
    const token = String(body.token || '').trim()
    if (!token) {
      sendJson(res, 400, { ok: false, error: '请填写 npm 访问令牌' })
      return
    }
    const registry = normalizeRegistry(body.registry || NPM.registry)
    const profile = await verifyNpmToken(token, registry)
    await writeSecret(ctx, 'npm', {
      token,
      username: profile.username,
      displayName: profile.username,
      registry,
    })
    sendJson(res, 200, { ok: true, data: await statePayload() })
  })

  route('exact', '/npm/disconnect', async (req, res) => {
    if ((req.method || 'GET').toUpperCase() !== 'POST') {
      sendJson(res, 405, { ok: false, error: '请使用 POST' })
      return
    }
    await removeSecret(ctx, 'npm')
    sendJson(res, 200, { ok: true, data: await statePayload() })
  })

  route('exact', '/npm/publish', async (req, res) => {
    if ((req.method || 'GET').toUpperCase() !== 'POST') {
      sendJson(res, 405, { ok: false, error: '请使用 POST' })
      return
    }
    const body = JSON.parse((await readBody(req)) || '{}')
    const result = await npmPublish(ctx, body)
    sendJson(res, 200, { ok: true, data: result })
  })

  ctx.effect(() => () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        /* ignore */
      }
    }
  })
}

/* ── 入口 ─────────────────────────────────────────────────────────────── */

export function apply(ctx, rawConfig) {
  state.config = { ...loadConfig(), ...(rawConfig && typeof rawConfig === 'object' ? rawConfig : {}) }
  if (!PROVIDERS[state.config.defaultProvider]) state.config.defaultProvider = DEFAULTS.defaultProvider

  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true })
  } catch {
    /* ignore */
  }

  registerTools(ctx)
  // webServer 是可选服务：用 ctx.inject 拿到注入后的子 context 再注册路由。
  // 没有 web 端的 profile（headless/SDK）里回调不执行，插件其余功能照常工作。
  ctx.inject(['webServer'], (scope) => { registerRoutes(scope) })
  log('info', '已加载 v' + PLUGIN_VERSION + '，工具：' + state.toolStatus.registered.join(', '))
}
