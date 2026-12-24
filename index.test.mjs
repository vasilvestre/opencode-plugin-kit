import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { DEFAULT_LOG_FILE, inRollout, makeLogger, makeRollout, resolveLogTarget } from './index.js'

test('resolveLogTarget selects the shared file for true and "1"', () => {
  assert.equal(resolveLogTarget(true), DEFAULT_LOG_FILE)
  assert.equal(resolveLogTarget('1'), DEFAULT_LOG_FILE)
  assert.match(DEFAULT_LOG_FILE, /\.local\/share\/opencode\/plugin-metrics\.jsonl$/)
})

test('resolveLogTarget keeps an explicit path and rejects the rest', () => {
  assert.equal(resolveLogTarget('/tmp/my.jsonl'), '/tmp/my.jsonl')
  assert.equal(resolveLogTarget(false), null)
  assert.equal(resolveLogTarget(''), null)
  assert.equal(resolveLogTarget(undefined), null)
  assert.equal(resolveLogTarget(null), null)
})

test('makeLogger writes one JSON line per event with ts, plugin, event and fields', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-'))
  const file = join(dir, 'nested', 'metrics.jsonl')
  const log = makeLogger('opencode-demo', { log: file })
  log('first', { count: 2 })
  log('second')
  const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines.length, 2)
  assert.equal(lines[0].plugin, 'opencode-demo')
  assert.equal(lines[0].event, 'first')
  assert.equal(lines[0].count, 2)
  assert.match(lines[0].ts, /^\d{4}-\d{2}-\d{2}T/)
  assert.equal(lines[1].event, 'second')
  assert.equal(Object.hasOwn(lines[1], 'plugin'), true)
})

test('makeLogger reads OPENCODE_PLUGIN_LOG when options.log is absent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-'))
  const file = join(dir, 'env.jsonl')
  const previous = process.env.OPENCODE_PLUGIN_LOG
  process.env.OPENCODE_PLUGIN_LOG = file
  try {
    makeLogger('opencode-demo', {})( 'env', { ok: true })
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).ok, true)
  } finally {
    if (previous === undefined) delete process.env.OPENCODE_PLUGIN_LOG
    else process.env.OPENCODE_PLUGIN_LOG = previous
  }
})

test('options.log wins over the environment', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-'))
  const file = join(dir, 'opt.jsonl')
  const envFile = join(dir, 'env.jsonl')
  const previous = process.env.OPENCODE_PLUGIN_LOG
  process.env.OPENCODE_PLUGIN_LOG = envFile
  try {
    makeLogger('opencode-demo', { log: file })('opt')
    assert.equal(readFileSync(file, 'utf8').length > 0, true)
    assert.throws(() => readFileSync(envFile, 'utf8'))
  } finally {
    if (previous === undefined) delete process.env.OPENCODE_PLUGIN_LOG
    else process.env.OPENCODE_PLUGIN_LOG = previous
  }
})

test('makeLogger returns a no-op when logging is off', () => {
  const previous = process.env.OPENCODE_PLUGIN_LOG
  delete process.env.OPENCODE_PLUGIN_LOG
  try {
    const log = makeLogger('opencode-demo', undefined)
    assert.doesNotThrow(() => log('nothing', { a: 1 }))
  } finally {
    if (previous !== undefined) process.env.OPENCODE_PLUGIN_LOG = previous
  }
})

test('a broken log path never throws', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-'))
  const blocker = join(dir, 'file')
  writeFileSync(blocker, 'x')
  const log = makeLogger('opencode-demo', { log: join(blocker, 'child.jsonl') })
  assert.doesNotThrow(() => log('broken', { a: 1 }))
})

test('a write failure after the first event never throws', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-'))
  const file = join(dir, 'metrics.jsonl')
  const log = makeLogger('opencode-demo', { log: file })
  log('ok')
  // Replace the file with a directory so the second append fails.
  rmSync(file)
  mkdirSync(file)
  assert.doesNotThrow(() => log('still-broken'))
})

const sessions = (table) => ({ get: async ({ sessionID }) => table[sessionID] })

test('inRollout is stable, respects its bounds and splits near the percentage', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => `ses_${i}`)
  assert.equal(ids.some((id) => inRollout('a', id, 0)), false)
  assert.equal(ids.every((id) => inRollout('a', id, 100)), true)
  assert.equal(inRollout('a', 'ses_1', 50), inRollout('a', 'ses_1', 50))
  const share = ids.filter((id) => inRollout('a', id, 30)).length / ids.length
  assert.ok(share > 0.27 && share < 0.33, `share ${share}`)
})

test('two plugins split the same sessions independently', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => `ses_${i}`)
  const same = ids.filter((id) => inRollout('a', id, 50) === inRollout('b', id, 50)).length / ids.length
  assert.ok(same > 0.46 && same < 0.54, `same ${same}`)
})

test('a plugin without a rollout is always on and logs nothing', async () => {
  const events = []
  const isOn = makeRollout('a', { options: {} }, (...event) => events.push(event))
  assert.equal(await isOn('ses_1'), true)
  assert.deepEqual(events, [])
})

test('an invalid rollout leaves the plugin on', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const isOn = makeRollout('a', { options: { rollout: '50%' } })
  assert.equal(await isOn('ses_1'), true)
  assert.equal(warn.mock.callCount(), 1)
})

test('subagents and forks join the group of the session they come from', async () => {
  const table = { root: {}, child: { parentID: 'root' }, grandchild: { parentID: 'child' }, fork: { fork: { sessionID: 'root' } } }
  const events = []
  const isOn = makeRollout('a', { options: { rollout: 50 }, session: sessions(table) }, (event, fields) => events.push(fields))
  const expected = inRollout('a', 'root', 50)
  for (const id of Object.keys(table)) assert.equal(await isOn(id), expected)
  assert.deepEqual(events.map((e) => e.root), ['root', 'root', 'root', 'root'])
})

test('the group is logged once per session', async () => {
  const events = []
  const isOn = makeRollout('a', { options: { rollout: 100 }, session: sessions({ ses_1: {} }) }, (event, fields) => events.push([event, fields]))
  await Promise.all([isOn('ses_1'), isOn('ses_1')])
  assert.deepEqual(events, [['rollout', { sessionID: 'ses_1', root: 'ses_1', on: true, percent: 100 }]])
})

test('a failed session lookup still draws, and marks the session as unusable', async () => {
  const events = []
  const session = { get: async () => { throw new Error('gone') } }
  const isOn = makeRollout('a', { options: { rollout: 50 }, session }, (event, fields) => events.push(fields))
  assert.equal(await isOn('ses_1'), inRollout('a', 'ses_1', 50))
  assert.equal(events[0].root, null)
})
