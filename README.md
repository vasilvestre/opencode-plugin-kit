# @vasilvestre/opencode-plugin-kit

Shared helpers for the `vasilvestre/opencode-*` plugins. A plugin imports the kit
so every plugin writes the same JSONL lines to the same file, and one reader can
aggregate all of them.

Only OpenCode v2 is supported. OpenCode v1 is not.

The package has no dependency. It does two things: it logs, and it turns a plugin
on for a share of sessions. It does not wrap plugin hooks.

## What it exports

```js
import { resolveLogTarget, makeLogger, DEFAULT_LOG_FILE } from '@vasilvestre/opencode-plugin-kit'
```

| Export | Role |
| --- | --- |
| `DEFAULT_LOG_FILE` | `~/.local/share/opencode/plugin-metrics.jsonl` |
| `resolveLogTarget(value)` | `true` or `"1"` gives `DEFAULT_LOG_FILE`, a non-empty string is a path, anything else gives `null` |
| `makeRollout(plugin, ctx, log)` | Returns `isOn(sessionID)`. Always true without `options.rollout`. |
| `inRollout(plugin, sessionID, percent)` | The draw itself, without the session lookup |
| `makeLogger(plugin, options)` | Returns `log(event, fields)`. Logging is off when neither `options.log` nor `OPENCODE_PLUGIN_LOG` is set. |

`plugin` is the log name without the `@vasilvestre/` prefix, for example
`opencode-shell-guard`.

Every line has this shape:

```json
{"ts":"2026-12-15T12:00:00.000Z","plugin":"opencode-shell-guard","event":"shell","action":"rewrite","kind":"cd"}
```

The logger never throws. A missing directory, a read-only path or a broken
event drops the line and leaves the hook alone.

## Use in a plugin

Before:

```js
function makeLogger(options) {
  const raw = options?.log ?? process.env.OPENCODE_PLUGIN_LOG
  // ... 25 lines
}
```

After:

```js
import { makeLogger } from '@vasilvestre/opencode-plugin-kit'

export default {
  id: 'vasilvestre.opencode-shell-guard',
  async setup(ctx) {
    const log = makeLogger('opencode-shell-guard', ctx.options)
    await ctx.shell.hook('create.before', (event) => {
      log('shell', { action: 'rewrite', kind: 'cd' })
    })
  },
}
```

Turn logging on with the plugin option `"log": true` in `opencode.jsonc`, or for
every plugin at once with `OPENCODE_PLUGIN_LOG=1`.

## Turn a plugin on for a share of sessions

An A/B test on real work. The user sets a percentage:

```jsonc
{ "package": "@vasilvestre/opencode-hashline-edit", "options": { "log": true, "rollout": 50 } }
```

The plugin asks once per hook, and does nothing when the answer is no:

```js
const log = makeLogger('opencode-demo', ctx.options)
const isOn = makeRollout('opencode-demo', ctx, log)
await ctx.session.hook('context', async (event) => {
  if (!(await isOn(event.sessionID))) return
  // ...
})
```

- The draw is a hash of the plugin name and the session ID. It never changes
  during a session, so the prompt cache holds.
- Subagents and forks follow the session they come from.
- Each session logs one `rollout` event: `{sessionID, root, on, percent}`. Leave
  out the sessions with `root: null`, their parent could not be read.
- A tool added with `ctx.tool.transform` exists in every session. Remove it from
  `event.tools` in the `context` hook, and undo any text you added to other tools.

## Update a plugin

1. Add `"dependencies": { "@vasilvestre/opencode-plugin-kit": "^0.1.0" }` to the
   plugin `package.json`.
2. Import `makeLogger` and delete the local logger.
3. Run `npm install` and `npm test`.
4. Bump the plugin version, commit and push. Its release workflow publishes.

```bash
npm test
```

Next: read the aggregate with `node measure.mjs` in `not-oh-my-opencode`.
