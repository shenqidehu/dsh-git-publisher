import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-gp-home-'))
process.env.DSH_HOME = home

const plugin = await import('../index.js')

const registered = []
let record
let recordKey

const credentials = {
  async readRecord(key) {
    return record && recordKey === key ? record : undefined
  },
  async modifyRecord(key, mutate) {
    record = await mutate(record)
    recordKey = key
    return record
  },
  async deleteRecord() {
    record = undefined
    recordKey = undefined
  },
}

const ctx = {
  get(name) {
    if (name === 'credentials') return credentials
    return undefined
  },
  tools: {
    register(definition) {
      registered.push(definition)
    },
  },
  effect(callback) {
    const cleanup = callback()
    return () => {
      if (typeof cleanup === 'function') cleanup()
    }
  },
  on() {
    return () => {}
  },
  inject() {
    return () => {}
  },
}

await plugin.apply(ctx, {})
const tools = new Map(registered.map((definition) => [definition.name, definition]))
assert.ok(tools.has('repo_publish'))

const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-gp-repo-'))
try {
  fs.writeFileSync(path.join(repoDir, 'README.md'), '# demo' + String.fromCharCode(10))
  record = { kind: 'api-key', key: 'fake-token-for-test', env: { username: 'testuser' } }
  recordKey = 'dsh-git-publisher/github'

  let failure
  try {
    await tools.get('repo_publish').execute({
      provider: 'github',
      path: repoDir,
      repo: 'demo',
      skipCreate: true,
      branch: 'main',
    }, {})
  } catch (error) {
    failure = error
  }

  assert.ok(failure, 'a push with a fake token must fail')
  assert.match(failure.message, /推送失败/, 'failure must come from the push step')

  const log = spawnSync('git', ['-C', repoDir, 'log', '--oneline'], { encoding: 'utf8' })
  assert.equal(log.status, 0, 'a commit must exist: ' + log.stderr)
  assert.ok(log.stdout.trim().length > 0, 'commit log must not be empty')

  const remote = spawnSync('git', ['-C', repoDir, 'remote', 'get-url', 'origin'], { encoding: 'utf8' })
  assert.equal(remote.stdout.trim(), 'https://github.com/testuser/demo.git')

  const tmpFiles = fs.existsSync(path.join(home, 'dsh-git-publisher', 'tmp'))
    ? fs.readdirSync(path.join(home, 'dsh-git-publisher', 'tmp'))
    : []
  assert.deepEqual(tmpFiles, [], 'temporary credential files must be removed')

  console.log('publish-flow.test.mjs: init/commit/remote/push-failure assertions passed')
} finally {
  fs.rmSync(repoDir, { recursive: true, force: true })
  fs.rmSync(home, { recursive: true, force: true })
}
