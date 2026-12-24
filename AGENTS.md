# AGENTS.md

## What this repo ships

One npm package, `@vasilvestre/opencode-plugin-kit`: the shared JSONL metrics
logger and the per-session rollout for the `vasilvestre/opencode-*` plugins.

## Layout

| File | Role |
| --- | --- |
| `index.js` | `resolveLogTarget`, `makeLogger`, `DEFAULT_LOG_FILE`, `makeRollout`, `inRollout` |
| `index.d.ts` | Types for TypeScript plugins (hashline-edit) |
| `index.test.mjs` | The whole test suite, `node --test` |

## Hard rules

- No dependency outside `node:` builtins.
- The logger never throws: a broken path or event drops the line.
- The JSONL shape stays `{ts, plugin, event, ...fields}`. The aggregator
  (`measure.mjs` in not-oh-my-opencode) reads those fields.
- Do not add hook wrappers or plugin definitions here until two plugins need the
  same code.

## Before you commit

```bash
npm test
```

## Release

The `Release` workflow publishes when the `package.json` version is absent from
npm. Bump first, push second.

```bash
npm version patch --no-git-tag-version
git add -A && git commit -m "chore: release X.Y.Z"
git push origin main
```

## Commits

Imperative subject, 72 characters or fewer, no trailing period.
