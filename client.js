/**
 * dsh-git-publisher — 浏览器半侧（设置页「代码托管发布」）
 * ----------------------------------------------------------------------------
 * 手写 client-module bundle（无需构建）：在 settings.section 注册一个设置页，
 * 用于绑定 GitHub / AtomGit 账号、设置默认发布参数、从界面直接发布仓库。
 *
 * 注册 id 必须等于 package.json 的 name（dsh-git-publisher）。
 */
window.__ModuleLoader__.load({
  id: 'dsh-git-publisher',
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    var React = require('react')
    var h = React.createElement
    var useState = React.useState
    var useEffect = React.useEffect

    var API = '/dsh-git-publisher'

    /* ── CSS ─────────────────────────────────────────────────────────────── */
    var CSS = [
      '.__gp_page{padding:18px 20px 32px;box-sizing:border-box;color:var(--dsw-alias-label-primary,#e6edf3)}',
      '.__gp_root{max-width:780px;display:flex;flex-direction:column;gap:14px;font-size:13px;color:var(--dsw-alias-label-primary,#e6edf3)}',
      '.__gp_card{border:1px solid var(--dsw-alias-border-l2,#30363d);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:11px;background:var(--dsw-alias-bg-layer-2,rgba(255,255,255,.02))}',
      '.__gp_cardHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.__gp_cardTitle{font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary,#8b949e)}',
      '.__gp_spacer{flex:1}',
      '.__gp_row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.__gp_grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}',
      '.__gp_meta{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.__gp_metaK{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e)}',
      '.__gp_metaV{font-size:12px;font-family:ui-monospace,Consolas,monospace;color:var(--dsw-alias-label-primary,#e6edf3);word-break:break-all}',
      '.__gp_btn{border:1px solid var(--dsw-alias-border-l2,#30363d);background:var(--dsw-alias-bg-layer-3,#1f242d);color:var(--dsw-alias-label-primary,#e6edf3);border-radius:8px;padding:5px 12px;font:inherit;font-size:12px;line-height:1.3;cursor:pointer;white-space:nowrap}',
      '.__gp_btn:hover:not(:disabled){border-color:var(--dsw-alias-state-business-primary,#3964fe)}',
      '.__gp_btn:disabled{opacity:.45;cursor:default}',
      '.__gp_btnPrimary{background:var(--dsw-alias-state-business-primary,#3964fe);border-color:var(--dsw-alias-state-business-primary,#3964fe);color:#fff}',
      '.__gp_btnDanger{color:#f87171;border-color:rgba(248,113,113,.45)}',
      '.__gp_pill{display:inline-flex;align-items:center;gap:5px;font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,#30363d);color:var(--dsw-alias-label-secondary,#9aa4b2);white-space:nowrap}',
      '.__gp_dot{width:6px;height:6px;border-radius:50%;background:#6b7280;flex:none}',
      '.__gp_dotOk{background:#22c55e;box-shadow:0 0 0 2px rgba(34,197,94,.16)}',
      '.__gp_dotBad{background:#ef4444}',
      '.__gp_hint{font-size:11px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#8b949e)}',
      '.__gp_error{border:1px solid rgba(248,113,113,.4);background:rgba(248,113,113,.08);color:#fca5a5;border-radius:8px;padding:7px 10px;font-size:12px;line-height:1.55;word-break:break-word;white-space:pre-wrap}',
      '.__gp_notice{border:1px solid rgba(34,197,94,.4);background:rgba(34,197,94,.08);color:#86efac;border-radius:8px;padding:7px 10px;font-size:12px;line-height:1.55;word-break:break-word}',
      '.__gp_input{border:1px solid var(--dsw-alias-border-l2,#30363d);background:var(--dsw-alias-bg-layer-3,#1f242d);color:var(--dsw-alias-label-primary,#e6edf3);border-radius:8px;padding:5px 9px;font:inherit;font-size:12px;box-sizing:border-box;outline:none;min-width:0}',
      '.__gp_input:focus{border-color:var(--dsw-alias-state-business-primary,#3964fe)}',
      '.__gp_grow{flex:1;min-width:180px}',
      '.__gp_label{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b949e);display:flex;flex-direction:column;gap:3px}',
      '.__gp_check{display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer}',
      '.__gp_check input{accent-color:var(--dsw-alias-state-business-primary,#3964fe)}',
      '.__gp_link{color:var(--dsw-alias-state-business-primary,#58a6ff);text-decoration:none;font-size:11px}',
      '.__gp_link:hover{text-decoration:underline}',
      '.__gp_result{border-top:1px dashed var(--dsw-alias-border-l2,#30363d);padding-top:9px;display:flex;flex-direction:column;gap:4px}',
      '.__gp_provider{border:1px solid var(--dsw-alias-border-l2,#30363d);border-radius:9px;padding:10px 12px;display:flex;flex-direction:column;gap:9px;background:rgba(255,255,255,.015)}',
      '.__gp_providerHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.__gp_providerName{font-size:13px;font-weight:600}',
      '.__gp_steps{font-size:11px;color:var(--dsw-alias-label-secondary,#9aa4b2);line-height:1.6;word-break:break-word}'
    ].join('')

    var STYLE_ID = 'dsh-git-publisher/panel.css'
    function ensureStyle() {
      if (typeof document === 'undefined') return
      if (document.querySelector('style[data-plugin-css="' + STYLE_ID + '"]') !== null) return
      var tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-git-publisher'
      tag.dataset.pluginCss = STYLE_ID
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    /* ── HTTP ────────────────────────────────────────────────────────────── */
    function request(method, path, body) {
      var init = { method: method, headers: { Accept: 'application/json' } }
      if (body !== undefined) {
        init.headers['Content-Type'] = 'application/json'
        init.body = JSON.stringify(body)
      }
      return fetch(API + path, init).then(function (response) {
        return response.json().then(
          function (payload) {
            if (!response.ok || payload.ok === false) {
              var error = new Error((payload && payload.error) || ('HTTP ' + response.status))
              error.code = payload && payload.code
              throw error
            }
            return payload
          },
          function () {
            throw new Error('HTTP ' + response.status + '（响应不是 JSON）')
          }
        )
      })
    }

    /* ── 原子组件 ────────────────────────────────────────────────────────── */
    function Dot(props) {
      var cls = '__gp_dot' + (props.ok ? ' __gp_dotOk' : props.bad ? ' __gp_dotBad' : '')
      return h('span', { className: cls })
    }

    function Meta(props) {
      return h('div', { className: '__gp_meta' },
        h('div', { className: '__gp_metaK' }, props.label),
        h('div', { className: '__gp_metaV' }, props.value === '' || props.value === undefined ? '—' : props.value)
      )
    }

    function ProviderCard(props) {
      var provider = props.provider
      var tokenState = useState('')
      var token = tokenState[0]
      var setToken = tokenState[1]
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var errorState = useState('')
      var error = errorState[0]
      var setError = errorState[1]

      function connect() {
        var value = token.trim()
        if (!value) {
          setError('请填写访问令牌')
          return
        }
        setBusy(true)
        setError('')
        request('POST', '/connect', { provider: provider.id, token: value })
          .then(function (payload) {
            setToken('')
            props.onChanged(payload)
          })
          .catch(function (failure) { setError(failure.message) })
          .then(function () { setBusy(false) })
      }

      function disconnect() {
        setBusy(true)
        setError('')
        request('POST', '/disconnect', { provider: provider.id })
          .then(function (payload) { props.onChanged(payload) })
          .catch(function (failure) { setError(failure.message) })
          .then(function () { setBusy(false) })
      }

      var connected = provider.connected
      return h('div', { className: '__gp_provider' },
        h('div', { className: '__gp_providerHead' },
          h(Dot, { ok: connected, bad: false }),
          h('span', { className: '__gp_providerName' }, provider.label),
          h('span', { className: '__gp_pill' }, connected ? '已连接' : '未连接'),
          connected ? h('span', { className: '__gp_metaV' }, provider.username || '(未知账号)') : null,
          h('span', { className: '__gp_spacer' }),
          h('a', { className: '__gp_link', href: provider.tokenUrl, target: '_blank', rel: 'noreferrer' }, '获取令牌 ↗')
        ),
        connected
          ? h('div', { className: '__gp_row' },
            h('span', { className: '__gp_hint' }, provider.tokenHint),
            h('span', { className: '__gp_spacer' }),
            h('button', { className: '__gp_btn __gp_btnDanger', disabled: busy, onClick: disconnect }, busy ? '处理中…' : '断开连接')
          )
          : h('div', { className: '__gp_row' },
            h('input', {
              className: '__gp_input __gp_grow',
              type: 'password',
              placeholder: provider.tokenHint,
              value: token,
              autoComplete: 'off',
              spellCheck: false,
              onChange: function (event) { setToken(event.target.value) }
            }),
            h('button', { className: '__gp_btn __gp_btnPrimary', disabled: busy, onClick: connect }, busy ? '验证中…' : '连接')
          ),
        error ? h('div', { className: '__gp_error' }, error) : null
      )
    }

    /* ── npm 账号卡片 ────────────────────────────────────────────────────── */
    function NpmCard(props) {
      var account = props.account || {}
      var tokenState = useState('')
      var token = tokenState[0]
      var setToken = tokenState[1]
      var registryState = useState(account.registry || 'https://registry.npmjs.org/')
      var registry = registryState[0]
      var setRegistry = registryState[1]
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var errorState = useState('')
      var error = errorState[0]
      var setError = errorState[1]

      function connect() {
        var value = token.trim()
        if (!value) {
          setError('请填写 npm 访问令牌')
          return
        }
        setBusy(true)
        setError('')
        request('POST', '/npm/connect', { token: value, registry: registry.trim() || undefined })
          .then(function (payload) {
            setToken('')
            props.onChanged(payload)
          })
          .catch(function (failure) { setError(failure.message) })
          .then(function () { setBusy(false) })
      }

      function disconnect() {
        setBusy(true)
        setError('')
        request('POST', '/npm/disconnect')
          .then(function (payload) { props.onChanged(payload) })
          .catch(function (failure) { setError(failure.message) })
          .then(function () { setBusy(false) })
      }

      var connected = account.connected
      return h('div', { className: '__gp_provider' },
        h('div', { className: '__gp_providerHead' },
          h(Dot, { ok: connected, bad: false }),
          h('span', { className: '__gp_providerName' }, 'npm'),
          h('span', { className: '__gp_pill' }, connected ? '已连接' : '未连接'),
          connected ? h('span', { className: '__gp_metaV' }, account.username || '(未知账号)') : null,
          h('span', { className: '__gp_spacer' }),
          h('a', {
            className: '__gp_link',
            href: account.tokenUrl || 'https://www.npmjs.com/settings/~/tokens',
            target: '_blank',
            rel: 'noreferrer'
          }, '获取令牌 ↗')
        ),
        connected
          ? h('div', { className: '__gp_row' },
            h('span', { className: '__gp_hint' }, 'registry：' + (account.registry || 'https://registry.npmjs.org/')),
            h('span', { className: '__gp_spacer' }),
            h('button', { className: '__gp_btn __gp_btnDanger', disabled: busy, onClick: disconnect }, busy ? '处理中…' : '断开连接')
          )
          : h('div', { className: '__gp_row' },
            h('input', {
              className: '__gp_input __gp_grow',
              type: 'password',
              placeholder: account.tokenHint || 'npm access token',
              value: token,
              autoComplete: 'off',
              spellCheck: false,
              onChange: function (event) { setToken(event.target.value) }
            }),
            h('input', {
              className: '__gp_input',
              placeholder: 'registry',
              value: registry,
              onChange: function (event) { setRegistry(event.target.value) }
            }),
            h('button', { className: '__gp_btn __gp_btnPrimary', disabled: busy, onClick: connect }, busy ? '验证中…' : '连接')
          ),
        error ? h('div', { className: '__gp_error' }, error) : null
      )
    }

    /* ── 设置页 ──────────────────────────────────────────────────────────── */
    function Panel() {
      var dataState = useState(null)
      var data = dataState[0]
      var setData = dataState[1]
      var errorState = useState('')
      var error = errorState[0]
      var setError = errorState[1]
      var noticeState = useState('')
      var notice = noticeState[0]
      var setNotice = noticeState[1]
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var resultState = useState(null)
      var result = resultState[0]
      var setResult = resultState[1]
      var formState = useState({ path: '', repo: '', description: '', isPrivate: true, branch: '' })
      var form = formState[0]
      var setForm = formState[1]
      var npmFormState = useState({ path: '', tag: 'latest', access: 'public' })
      var npmForm = npmFormState[0]
      var setNpmForm = npmFormState[1]
      var npmResultState = useState(null)
      var npmResult = npmResultState[0]
      var setNpmResult = npmResultState[1]
      var npmBusyState = useState(false)
      var npmBusy = npmBusyState[0]
      var setNpmBusy = npmBusyState[1]

      function applyPayload(payload) {
        if (payload && payload.data) setData(payload.data)
      }

      function refresh() {
        request('GET', '/state')
          .then(applyPayload)
          .catch(function (failure) { setError(failure.message) })
      }

      useEffect(function () {
        refresh()
      }, [])

      function patchForm(key, value) {
        setForm(function (current) {
          var next = {}
          for (var k in current) next[k] = current[k]
          next[key] = value
          return next
        })
      }

      function saveSettings(patch) {
        setBusy(true)
        setError('')
        setNotice('')
        request('POST', '/settings', { patch: patch })
          .then(function (payload) {
            applyPayload(payload)
            setNotice('设置已保存')
          })
          .catch(function (failure) { setError(failure.message) })
          .then(function () { setBusy(false) })
      }

      function publish(dryRun) {
        if (!form.path.trim()) {
          setError('请填写要发布的本地目录（绝对路径）')
          return
        }
        setBusy(true)
        setError('')
        setNotice('')
        setResult(null)
        request('POST', '/publish', {
          provider: data && data.config ? data.config.defaultProvider : 'github',
          path: form.path.trim(),
          repo: form.repo.trim() || undefined,
          description: form.description.trim() || undefined,
          private: form.isPrivate,
          branch: form.branch.trim() || undefined,
          dryRun: dryRun
        })
          .then(function (payload) {
            setResult(payload.data)
            if (!dryRun) setNotice('发布完成')
            refresh()
          })
          .catch(function (failure) { setError(failure.message) })
          .then(function () { setBusy(false) })
      }

      function patchNpm(key, value) {
        setNpmForm(function (current) {
          var next = {}
          for (var k in current) next[k] = current[k]
          next[key] = value
          return next
        })
      }

      function publishNpm(dryRun) {
        if (!npmForm.path.trim()) {
          setError('请填写 npm 包目录（含 package.json）')
          return
        }
        setNpmBusy(true)
        setError('')
        setNotice('')
        setNpmResult(null)
        request('POST', '/npm/publish', {
          path: npmForm.path.trim(),
          tag: npmForm.tag.trim() || 'latest',
          access: npmForm.access,
          dryRun: dryRun
        })
          .then(function (payload) {
            setNpmResult(payload.data)
            if (!dryRun) setNotice('npm 发布完成')
            refresh()
          })
          .catch(function (failure) { setError(failure.message) })
          .then(function () { setNpmBusy(false) })
      }

      if (!data) {
        return h('div', { className: '__gp_root' },
          h('div', { className: '__gp_card' }, h('div', { className: '__gp_hint' }, error || '正在读取插件状态…'))
        )
      }

      var config = data.config || {}
      var providers = data.providers || []
      var storeText = data.store === 'credentials' ? 'DSH 凭据服务' : '本地文件（0600）'
      var gitText = data.gitVersion || '未找到 git'

      return h('div', { className: '__gp_root' },
        h('div', { className: '__gp_card' },
          h('div', { className: '__gp_cardHead' },
            h('div', { className: '__gp_cardTitle' }, '账号连接'),
            h('span', { className: '__gp_spacer' }),
            h('span', { className: '__gp_pill' }, '令牌存储：' + storeText),
            h('span', { className: '__gp_pill' }, gitText)
          ),
          h('div', { className: '__gp_hint' },
            '令牌只用于创建仓库、推送和 npm 发布，保存在 DSH 凭据服务里，不会写入 git remote 或日志。绑定后可在对话里直接让 Agent 调用 repo_publish / npm_publish。'
          ),
          providers.map(function (provider) {
            return h(ProviderCard, {
              key: provider.id,
              provider: provider,
              onChanged: function (payload) {
                applyPayload(payload)
                setNotice(provider.label + ' 账号状态已更新')
              }
            })
          }),
          h(NpmCard, {
            key: 'npm',
            account: data.npm || {},
            onChanged: function (payload) {
              applyPayload(payload)
              setNotice('npm 账号状态已更新')
            }
          }),
          error ? h('div', { className: '__gp_error' }, error) : null,
          notice ? h('div', { className: '__gp_notice' }, notice) : null
        ),

        h('div', { className: '__gp_card' },
          h('div', { className: '__gp_cardHead' }, h('div', { className: '__gp_cardTitle' }, '默认发布设置')),
          h('div', { className: '__gp_grid' },
            h('label', { className: '__gp_label' }, '默认平台',
              h('select', {
                className: '__gp_input',
                value: config.defaultProvider || 'github',
                onChange: function (event) { saveSettings({ defaultProvider: event.target.value }) }
              },
              providers.map(function (provider) {
                return h('option', { key: provider.id, value: provider.id }, provider.label)
              })
              )
            ),
            h('label', { className: '__gp_label' }, '默认分支',
              h('input', {
                className: '__gp_input',
                defaultValue: config.defaultBranch || 'main',
                onBlur: function (event) { saveSettings({ defaultBranch: event.target.value || 'main' }) }
              })
            ),
            h('label', { className: '__gp_label' }, '提交信息',
              h('input', {
                className: '__gp_input',
                defaultValue: config.commitMessage || '',
                onBlur: function (event) { saveSettings({ commitMessage: event.target.value }) }
              })
            ),
            h('label', { className: '__gp_check' },
              h('input', {
                type: 'checkbox',
                checked: Boolean(config.defaultPrivate),
                onChange: function (event) { saveSettings({ defaultPrivate: event.target.checked }) }
              }),
              '默认创建私有仓库'
            )
          )
        ),

        h('div', { className: '__gp_card' },
          h('div', { className: '__gp_cardHead' },
            h('div', { className: '__gp_cardTitle' }, '发布仓库'),
            h('span', { className: '__gp_spacer' }),
            h('span', { className: '__gp_hint' }, '在对话里让 Agent 调用 repo_publish 可省略目录（默认当前会话工作目录）')
          ),
          h('div', { className: '__gp_grid' },
            h('label', { className: '__gp_label __gp_grow' }, '本地目录（绝对路径）',
              h('input', {
                className: '__gp_input',
                placeholder: 'D:/projects/my-app',
                value: form.path,
                onChange: function (event) { patchForm('path', event.target.value) }
              })
            ),
            h('label', { className: '__gp_label' }, '仓库名（留空用目录名）',
              h('input', {
                className: '__gp_input',
                value: form.repo,
                onChange: function (event) { patchForm('repo', event.target.value) }
              })
            ),
            h('label', { className: '__gp_label __gp_grow' }, '描述（可选）',
              h('input', {
                className: '__gp_input',
                value: form.description,
                onChange: function (event) { patchForm('description', event.target.value) }
              })
            ),
            h('label', { className: '__gp_check' },
              h('input', {
                type: 'checkbox',
                checked: form.isPrivate,
                onChange: function (event) { patchForm('isPrivate', event.target.checked) }
              }),
              '私有仓库'
            )
          ),
          h('div', { className: '__gp_row' },
            h('button', { className: '__gp_btn', disabled: busy, onClick: function () { publish(true) } }, '预演'),
            h('button', { className: '__gp_btn __gp_btnPrimary', disabled: busy, onClick: function () { publish(false) } }, busy ? '处理中…' : '创建并推送'),
            h('span', { className: '__gp_hint' }, '会创建远程仓库（若不存在）、提交本地变更并推送当前分支')
          ),
          result
            ? h('div', { className: '__gp_result' },
              result.dryRun
                ? h('div', { className: '__gp_hint' }, '预演结果：' + (result.plan ? result.plan.repository : '') + ' → ' + result.webUrl)
                : h('div', { className: '__gp_row' },
                  h('span', { className: '__gp_hint' }, '已发布：'),
                  h('a', { className: '__gp_link', href: result.webUrl, target: '_blank', rel: 'noreferrer' }, result.webUrl)
                ),
              result.steps && result.steps.length
                ? h('div', { className: '__gp_steps' }, '步骤：' + result.steps.join(' → '))
                : null,
              (result.warnings || []).map(function (warning, index) {
                return h('div', { key: index, className: '__gp_hint' }, '⚠ ' + warning)
              })
            )
            : null
        ),

        h('div', { className: '__gp_card' },
          h('div', { className: '__gp_cardHead' },
            h('div', { className: '__gp_cardTitle' }, '发布 npm 包'),
            h('span', { className: '__gp_spacer' }),
            h('span', { className: '__gp_hint' }, '读取目录里的 package.json，用已连接的 npm 令牌执行 npm publish')
          ),
          h('div', { className: '__gp_grid' },
            h('label', { className: '__gp_label __gp_grow' }, '包目录（含 package.json）',
              h('input', {
                className: '__gp_input',
                placeholder: 'D:/projects/my-package',
                value: npmForm.path,
                onChange: function (event) { patchNpm('path', event.target.value) }
              })
            ),
            h('label', { className: '__gp_label' }, 'tag',
              h('input', {
                className: '__gp_input',
                value: npmForm.tag,
                onChange: function (event) { patchNpm('tag', event.target.value) }
              })
            ),
            h('label', { className: '__gp_label' }, 'access',
              h('select', {
                className: '__gp_input',
                value: npmForm.access,
                onChange: function (event) { patchNpm('access', event.target.value) }
              },
              h('option', { value: 'public' }, 'public'),
              h('option', { value: 'restricted' }, 'restricted')
              )
            )
          ),
          h('div', { className: '__gp_row' },
            h('button', { className: '__gp_btn', disabled: npmBusy, onClick: function () { publishNpm(true) } }, '预演'),
            h('button', { className: '__gp_btn __gp_btnPrimary', disabled: npmBusy, onClick: function () { publishNpm(false) } }, npmBusy ? '处理中…' : '发布到 npm'),
            h('span', { className: '__gp_hint' }, 'package.json 的 private 必须为 false；版本号不能已发布过')
          ),
          npmResult
            ? h('div', { className: '__gp_result' },
              h('div', { className: '__gp_row' },
                h('span', { className: '__gp_hint' }, npmResult.dryRun ? 'npm 预演：' : '已发布：'),
                h('a', { className: '__gp_link', href: npmResult.packageUrl, target: '_blank', rel: 'noreferrer' }, npmResult.packageUrl)
              ),
              h('div', { className: '__gp_steps' },
                '包：' + npmResult.name + '@' + npmResult.version + ' · tag ' + npmResult.tag + ' · ' + npmResult.access)
            )
            : null
        ),

        h('div', { className: '__gp_card' },
          h('div', { className: '__gp_cardTitle' }, '插件信息'),
          h('div', { className: '__gp_grid' },
            h(Meta, { label: '版本', value: data.plugin ? data.plugin.version : '' }),
            h(Meta, { label: '工具', value: (data.toolStatus && data.toolStatus.registered || []).join(', ') }),
            h(Meta, { label: '配置文件', value: '~/.dsh/dsh-git-publisher.json' })
          ),
          h('div', { className: '__gp_hint' },
            'Agent 工具：repo_status / repo_publish / repo_account 管理仓库发布；npm_status / npm_publish / npm_account 管理 npm 发布。'
          )
        )
      )
    }

    /* ── 插件中心版本 ────────────────────────────────────────────────────── */
    /** 使用页：直接发布仓库（设置项仍在「设置」页签）。 */
    function PublishPage() {
      var dataState = useState(null)
      var data = dataState[0]
      var setData = dataState[1]
      var errorState = useState('')
      var error = errorState[0]
      var setError = errorState[1]
      var noticeState = useState('')
      var notice = noticeState[0]
      var setNotice = noticeState[1]
      var busyState = useState(false)
      var busy = busyState[0]
      var setBusy = busyState[1]
      var resultState = useState(null)
      var result = resultState[0]
      var setResult = resultState[1]
      var formState = useState({ path: '', repo: '', description: '', isPrivate: true, branch: '' })
      var form = formState[0]
      var setForm = formState[1]

      useEffect(function () {
        request('GET', '/state')
          .then(function (payload) { if (payload && payload.data) setData(payload.data) })
          .catch(function (failure) { setError(failure.message) })
      }, [])

      function patchForm(key, value) {
        setForm(function (current) {
          var next = {}
          for (var k in current) next[k] = current[k]
          next[key] = value
          return next
        })
      }

      function publish(dryRun) {
        if (!form.path.trim()) {
          setError('请填写要发布的本地目录（绝对路径）')
          return
        }
        setBusy(true)
        setError('')
        setNotice('')
        setResult(null)
        request('POST', '/publish', {
          provider: data && data.config ? data.config.defaultProvider : 'github',
          path: form.path.trim(),
          repo: form.repo.trim() || undefined,
          description: form.description.trim() || undefined,
          private: form.isPrivate,
          branch: form.branch.trim() || undefined,
          dryRun: dryRun
        })
          .then(function (payload) {
            setResult(payload.data)
            if (!dryRun) setNotice('发布完成')
          })
          .catch(function (failure) { setError(failure.message) })
          .then(function () { setBusy(false) })
      }

      var config = (data && data.config) || {}
      var providerLabel = config.defaultProvider === 'atomgit' ? 'AtomGit' : 'GitHub'

      return h('div', { className: '__gp_page' },
        h('div', { className: '__gp_root' },
          h('div', { className: '__gp_card' },
            h('div', { className: '__gp_cardHead' },
              h('div', { className: '__gp_cardTitle' }, '发布仓库'),
              h('span', { className: '__gp_spacer' }),
              h('span', { className: '__gp_pill' }, '默认平台：' + providerLabel)
            ),
            h('div', { className: '__gp_hint' },
              '把本地目录一步发布为远程仓库：创建仓库（若不存在）、提交变更、推送分支。也可以在对话里让 Agent 调用 repo_publish。'
            ),
            h('div', { className: '__gp_grid' },
              h('label', { className: '__gp_label __gp_grow' }, '本地目录（绝对路径）',
                h('input', {
                  className: '__gp_input',
                  placeholder: 'D:/projects/my-app',
                  value: form.path,
                  onChange: function (event) { patchForm('path', event.target.value) }
                })
              ),
              h('label', { className: '__gp_label' }, '仓库名（留空用目录名）',
                h('input', {
                  className: '__gp_input',
                  value: form.repo,
                  onChange: function (event) { patchForm('repo', event.target.value) }
                })
              ),
              h('label', { className: '__gp_label __gp_grow' }, '描述（可选）',
                h('input', {
                  className: '__gp_input',
                  value: form.description,
                  onChange: function (event) { patchForm('description', event.target.value) }
                })
              ),
              h('label', { className: '__gp_check' },
                h('input', {
                  type: 'checkbox',
                  checked: form.isPrivate,
                  onChange: function (event) { patchForm('isPrivate', event.target.checked) }
                }),
                '私有仓库'
              )
            ),
            h('div', { className: '__gp_row' },
              h('button', { className: '__gp_btn', disabled: busy, onClick: function () { publish(true) } }, '预演'),
              h('button', { className: '__gp_btn __gp_btnPrimary', disabled: busy, onClick: function () { publish(false) } }, busy ? '处理中…' : '创建并推送'),
              h('span', { className: '__gp_hint' }, '会创建远程仓库（若不存在）、提交本地变更并推送当前分支')
            ),
            error ? h('div', { className: '__gp_error' }, error) : null,
            notice ? h('div', { className: '__gp_notice' }, notice) : null,
            result
              ? h('div', { className: '__gp_result' },
                result.dryRun
                  ? h('div', { className: '__gp_hint' }, '预演结果：' + (result.plan ? result.plan.repository : '') + ' → ' + result.webUrl)
                  : h('div', { className: '__gp_row' },
                    h('span', { className: '__gp_hint' }, '已发布：'),
                    h('a', { className: '__gp_link', href: result.webUrl, target: '_blank', rel: 'noreferrer' }, result.webUrl)
                  ),
                result.steps && result.steps.length
                  ? h('div', { className: '__gp_steps' }, '步骤：' + result.steps.join(' → '))
                  : null,
                (result.warnings || []).map(function (warning, index) {
                  return h('div', { key: index, className: '__gp_hint' }, '⚠ ' + warning)
                })
              )
              : null
          )
        )
      )
    }

    /** 设置页：账号连接 + 默认参数 + 插件信息。 */
    function SettingsPage() {
      return h('div', { className: '__gp_page' }, h(Panel, null))
    }

    /* ── 注册 ────────────────────────────────────────────────────────────── */
    function apply(ctx) {
      ensureStyle()
      // 插件中心（dsh-plugin-hub）：使用页 + 设置页。
      // 未安装 hub 时 inject 回调永不执行，插件静默降级。
      ctx.slots.inject('plugin-hub.usage', function () {
        return ctx.slots.register(
          { name: 'plugin-hub.usage', id: 'dsh-git-publisher', order: 30, label: 'Git 发布' },
          PublishPage
        )
      })
      ctx.slots.inject('plugin-hub.settings', function () {
        return ctx.slots.register(
          { name: 'plugin-hub.settings', id: 'dsh-git-publisher', order: 30, label: 'Git 发布' },
          SettingsPage
        )
      })
    }

    exports.apply = apply
    exports.inject = ['slots']
    return module.exports
  }
})
