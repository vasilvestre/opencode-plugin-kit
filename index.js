// Shared helpers for the vasilvestre/opencode-* plugins.
// Every plugin that logs uses the same JSONL shape, so one reader
// (`measure.mjs` in not-oh-my-opencode) can aggregate all of them.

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
