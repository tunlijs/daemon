import net from 'net'
import {spawn} from 'child_process'
import {isSea} from 'node:sea'
import type {DaemonRequestBase} from "./types.js";

export class DaemonClient<DaemonRequest extends DaemonRequestBase, DaemonResponse> {

  readonly #daemonSocketPath: string
  readonly #daemonMainPath: string
  readonly #envDaemonKey: string

  constructor(daemonSocketPath: string, daemonMainPath: string, envDaemonKey: string) {
    this.#daemonSocketPath = daemonSocketPath
    this.#daemonMainPath = daemonMainPath
    this.#envDaemonKey = envDaemonKey
  }

  async send(request: DaemonRequest): Promise<DaemonResponse> {
    const DAEMON_SOCKET_PATH = this.#daemonSocketPath
    return new Promise((resolve, reject) => {
      const socket = net.connect(DAEMON_SOCKET_PATH)
      let buffer = ''

      socket.on('connect', () => {
        socket.write(JSON.stringify(request) + '\n')
      })

      socket.on('data', (chunk) => {
        buffer += chunk.toString()
        const nl = buffer.indexOf('\n')
        if (nl === -1) return
        socket.destroy()
        try {
          resolve(JSON.parse(buffer.slice(0, nl)) as DaemonResponse)
        } catch {
          reject(new Error('Invalid daemon response'))
        }
      })

      socket.on('error', reject)
    })
  }

  async stop() {
    await this.send({type: 'shutdown'} as DaemonRequest)
    const deadline = Date.now() + 5000
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 100))
      if (!await this.isRunning()) return
    }
    throw new Error('Server daemon did not stop within 5 seconds')
  }

  async start(): Promise<void> {
    const envDaemonKey = this.#envDaemonKey
    this.spawnDaemon(envDaemonKey)
    const deadline = Date.now() + 5000
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 100))
      if (await this.isRunning()) return
    }
    throw new Error('Server daemon did not start within 5 seconds')
  }

  spawnDaemon(envDaemonKey: string) {
    const DAEMON_MAIN_PATH = this.#daemonMainPath
    if (isSea()) {
      // SEA binary: spawn itself with TUNLI_DAEMON=1 to enter daemon mode
      spawn(process.execPath, [], {
        env: {...process.env, [envDaemonKey]: '1'},
        detached: true,
        stdio: 'ignore',
      }).unref()
      return
    }

    // Dev / plain-JS mode:
    //   tsx as binary: node /path/tsx daemon-main.ts
    //   tsx as loader: node --import tsx/esm daemon-main.ts
    //   production:    node daemon-main.js
    const isTsxBinary = (process.argv[1] ?? '').includes('tsx')
    const nodeArgs = isTsxBinary
      ? [process.argv[1]!, DAEMON_MAIN_PATH]
      : [...process.execArgv, DAEMON_MAIN_PATH]
    spawn(process.execPath, nodeArgs, {detached: true, stdio: 'ignore'}).unref()
  }

  isRunning(): Promise<boolean> {
    return new Promise((resolve) => {
      const socket = net.connect(this.#daemonSocketPath)
      socket.on('connect', () => {
        socket.destroy();
        resolve(true)
      })
      socket.on('error', () => resolve(false))
    })
  }

  async ensureRunning(): Promise<void> {
    if (await this.isRunning()) return
    await this.start()
  }
}
