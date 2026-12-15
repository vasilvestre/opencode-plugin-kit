import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { DEFAULT_LOG_FILE, makeLogger, resolveLogTarget } from './index.js'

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
