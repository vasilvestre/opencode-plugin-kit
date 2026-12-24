// Shared helpers for the vasilvestre/opencode-* plugins.
// Every plugin that logs uses the same JSONL shape, so one reader
// (`measure.mjs` in not-oh-my-opencode) can aggregate all of them.

import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const DEFAULT_LOG_FILE = join(homedir(), '.local/share/opencode/plugin-metrics.jsonl')

// `true` or "1" selects the shared metrics file. Any other non-empty string is
// a custom path. Everything else disables logging and returns null.
export function resolveLogTarget(value) {
  if (value === true || value === '1') return DEFAULT_LOG_FILE
  if (typeof value === 'string' && value.length > 0) return value
  return null
}

// Opt-in metrics: `options.log` or OPENCODE_PLUGIN_LOG.
// `plugin` is the log name, without the @vasilvestre/ prefix, for example
// "opencode-shell-guard". The returned function never throws.
export function makeLogger(plugin, options) {
  const target = resolveLogTarget(options?.log ?? process.env.OPENCODE_PLUGIN_LOG)
  if (!target) return () => {}
  let ready = false
  return (event, fields) => {
    try {
      if (!ready) {
        mkdirSync(dirname(target), { recursive: true })
        ready = true
      }
      appendFileSync(
        target,
        JSON.stringify({ ts: new Date().toISOString(), plugin, event, ...fields }) + '\n',
      )
    } catch {
      // Logging is opt-in and must never break a hook or a tool call.
    }
  }
}

// The share of a rollout, in percent. null means "no rollout": always on.
export function resolveRollout(value) {
  if (value === undefined || value === null) return null
  if (typeof value === 'number' && value >= 0 && value <= 100) return value
  console.warn(`opencode-plugin-kit: rollout must be a number from 0 to 100, got ${JSON.stringify(value)}: ignored`)
  return null
}

// Same plugin and session, same answer: on every machine, after every restart.
// The plugin name is part of the hash so two rollouts split independently.
export function inRollout(plugin, sessionID, percent) {
  const draw = createHash('sha256').update(`${plugin}:${sessionID}`).digest().readUInt32BE(0) / 2 ** 32
  return draw * 100 < percent
}

// A subagent works for its parent and a fork carries its history, so both
// belong to the group of the session they come from.
async function rootSession(ctx, sessionID) {
  let id = sessionID
  for (const seen = new Set(); !seen.has(id); ) {
    seen.add(id)
    const session = await ctx.session.get({ sessionID: id })
    const info = session?.data ?? session
    const parent = info?.parentID ?? info?.fork?.sessionID ?? info?.metadata?.parentSessionID
    if (typeof parent !== 'string') break
    id = parent
  }
  return id
}

// Opt-in A/B test: `options.rollout` is the percentage of sessions that get the
// plugin. Returns isOn(sessionID), which the plugin asks in each of its hooks.
// The first call for a session logs its group as a `rollout` event.
export function makeRollout(plugin, ctx, log = () => {}) {
  const percent = resolveRollout(ctx.options?.rollout)
  if (percent === null) return async () => true
  // ponytail: one small entry per session for the life of the process, evict if it ever shows
  const groups = new Map()
  return (sessionID) => {
    if (typeof sessionID !== 'string') return Promise.resolve(true)
    if (!groups.has(sessionID)) {
      groups.set(
        sessionID,
        rootSession(ctx, sessionID)
          // `root: null` tells the reader to leave this session out: a subagent
          // drawn alone may not be in its parent's group.
          .catch(() => null)
          .then((root) => {
            const on = inRollout(plugin, root ?? sessionID, percent)
            log('rollout', { sessionID, root, on, percent })
            return on
          }),
      )
    }
    return groups.get(sessionID)
  }
}
