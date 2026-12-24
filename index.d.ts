export interface Logger {
  (event: string, fields?: Record<string, unknown>): void
}

export interface PluginOptions {
  log?: boolean | string
  rollout?: number
  [key: string]: unknown
}

export const DEFAULT_LOG_FILE: string
export function resolveLogTarget(value: unknown): string | null
export function makeLogger(plugin: string, options?: PluginOptions): Logger

export interface RolloutContext {
  // `any`: each plugin brings its own version of the OpenCode types.
  options?: any
  session?: any
}

export function resolveRollout(value: unknown): number | null
export function inRollout(plugin: string, sessionID: string, percent: number): boolean
export function makeRollout(
  plugin: string,
  ctx: RolloutContext,
  log?: Logger,
): (sessionID: unknown) => Promise<boolean>
