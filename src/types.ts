export interface LoggerInterface {
  debug(message: string): void

  info(message: string): void

  warn(message: string): void

  error(message: string): void

  verbose(message: string): void
}


export interface SocketEventMap {
  "close": [hadError: boolean];
}

export type DaemonRequestBase = Record<string, unknown> & {
  type: string
}
