import net from 'net'
import {unlinkSync} from 'node:fs'
import {SocketWrapper} from './SocketWrapper.js'
import {EventEmitter} from 'node:events'
import {blackHoleLogger} from "./blackHoleLogger.js";
import type {LoggerInterface} from "./types.js";

export class DaemonServer<DaemonRequest, DaemonResponse, DaemonEventMap extends Record<string, Array<unknown>>> {

  #server?: net.Server

  readonly #daemonSocketPath: string

  #logger: LoggerInterface = blackHoleLogger

  constructor(daemonSocketPath: string) {
    this.#daemonSocketPath = daemonSocketPath
    process.on('SIGTERM', () => this.shutdown())
    process.on('SIGINT', () => this.shutdown())
  }

  shutdown() {
    if (this.#shuttingDown) return
    this.#shuttingDown = true
    this.#logger.info('Daemon shutting down')

    this.#gracefulShutdownFn?.()
    this.#server?.close()

    try {
      unlinkSync(this.#daemonSocketPath)
    } catch { /* already gone */
    }
    process.exit(0)
  }

  #shuttingDown: boolean = false

  #eventEmitter = new EventEmitter

  #gracefulShutdownFn?: () => void

  async listen() {
    await new Promise<void>((resolve) => this.#server!.listen(this.#daemonSocketPath, resolve))
    this.#logger.info('Daemon listening')
  }


  set logger(logger: LoggerInterface) {
    this.#logger = logger
  }

  get logger(): LoggerInterface {
    return this.#logger
  }

  createServer(errorCallback: (req: DaemonRequest, socket: SocketWrapper<DaemonResponse>, e: any) => void): this {
    try {
      unlinkSync(this.#daemonSocketPath)
    } catch { /* stale socket */
    }
    const server = net.createServer((socket) => {
      socket.on('error', () => { /* swallow EPIPE / connection-reset from closed clients */
      })
      let buffer = ''
      socket.on('data', (chunk) => {
        buffer += chunk.toString()
        const nl = buffer.indexOf('\n')
        if (nl === -1) return
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        const req = JSON.parse(line) as DaemonRequest & { type: string }

        try {
          this.#eventEmitter.emit(req.type, req, new SocketWrapper(socket))
        } catch (e) {
          errorCallback(req, new SocketWrapper(socket), e)
        }
      })
    })

    this.#server = server
    return this
  }

  onShutdown(gracefulShutdownFn: () => void) {
    this.#gracefulShutdownFn = gracefulShutdownFn
  }

  get shuttingDown() {
    return this.#shuttingDown
  }

  on<E extends keyof DaemonEventMap>(eventName: E, listener: (req: DaemonEventMap[E][0], socket: SocketWrapper<DaemonResponse>) => void): this {
    this.#eventEmitter.on(eventName as string, listener as (...args: any[]) => void)
    return this
  }
}
