export interface Logger {
  (event: string, fields?: Record<string, unknown>): void
}

export interface PluginOptions {
  log?: boolean | string
  [key: string]: unknown
}

export const DEFAULT_LOG_FILE: string
export function resolveLogTarget(value: unknown): string | null
export function makeLogger(plugin: string, options?: PluginOptions): Logger
