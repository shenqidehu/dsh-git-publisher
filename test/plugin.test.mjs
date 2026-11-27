import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as plugin from '../index.js'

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
}

await plugin.apply(ctx, {})

const tools = new Map(registered.map((definition) => [definition.name, definition]))
assert.deepEqual(
  [...tools.keys()].sort(),
  ['repo_account', 'repo_publish', 'repo_status'],
  'all three tools must register',
)

const status = await tools.get('repo_status').execute({ path: process.cwd() }, {})
assert.equal(status.accounts.length, 2, 'both providers reported')
assert.equal(status.accounts.every((account) => account.connected === false), true, 'no account connected initially')
assert.equal(typeof status.git.isRepo, 'boolean')

const atomgit = status.accounts.find((account) => account.id === 'atomgit')
assert.ok(atomgit, 'AtomGit account entry must exist')
assert.equal(atomgit.tokenUrl.includes('docs.gitcode.com'), true, 'AtomGit token help link points at the current help page')
const github = status.accounts.find((account) => account.id === 'github')
assert.equal(github.tokenUrl, 'https://github.com/settings/tokens')

await assert.rejects(
  () => tools.get('repo_publish').execute({ provider: 'github', path: process.cwd() }, {}),
  /尚未连接/,
  'publishing without an account must fail with a clear message',
)

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-gp-test-'))
try {
  fs.writeFileSync(path.join(tmp, 'hello.txt'), 'hello')
  record = { kind: 'api-key', key: 'fake-token', env: { username: 'testuser' } }
  recordKey = 'dsh-git-publisher/github'

  const dry = await tools.get('repo_publish').execute({
    provider: 'github',
    path: tmp,
    repo: 'demo',
    dryRun: true,
  }, {})
  assert.equal(dry.dryRun, true)
  assert.equal(dry.plan.willInit, true)
  assert.equal(dry.plan.repository, 'testuser/demo')
  assert.equal(dry.webUrl, 'https://github.com/testuser/demo')

  const accountStatus = await tools.get('repo_account').execute({ action: 'status' }, {})
  assert.equal(accountStatus.accounts.find((account) => account.id === 'github').connected, true)

  await tools.get('repo_account').execute({ action: 'disconnect', provider: 'github' }, {})
  assert.equal(record, undefined, 'disconnect removes the stored record')
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}

console.log('plugin.test.mjs: all assertions passed')
