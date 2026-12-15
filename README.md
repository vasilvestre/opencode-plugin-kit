# @vasilvestre/opencode-plugin-kit

Shared helpers for the `vasilvestre/opencode-*` plugins. A plugin imports the kit
so every plugin writes the same JSONL lines to the same file, and one reader can
aggregate all of them.

The package has no dependency, and its one job is logging. It does not wrap
plugin hooks.

## What it exports

```js
import { resolveLogTarget, makeLogger, DEFAULT_LOG_FILE } from '@vasilvestre/opencode-plugin-kit'
```

| Export | Role |
| --- | --- |
| `DEFAULT_LOG_FILE` | `~/.local/share/opencode/plugin-metrics.jsonl` |
| `resolveLogTarget(value)` | `true` or `"1"` gives `DEFAULT_LOG_FILE`, a non-empty string is a path, anything else gives `null` |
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
